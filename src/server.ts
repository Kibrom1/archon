import express from 'express';
import cors from 'cors';
import { mkdirSync, writeFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { ArchitectAgent } from './agents/architect.js';
import { CoderAgent } from './agents/coder.js';
import { TesterAgent } from './agents/tester.js';
import { AuditorAgent } from './agents/auditor.js';
import { extractFilesFromMarkdown, writeExtractedFiles } from './core/codeExtractor.js';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const port = 3001;

// Root of the project (one level up from src/)
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const OUTPUTS_DIR = join(PROJECT_ROOT, 'outputs');

app.use(cors());
app.use(express.json());

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Sanitise a topic string into a safe folder name */
function slugify(str: string): string {
    return str
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 50);
}

/** Save a text file, creating parent dirs as needed */
function saveFile(dir: string, filename: string, content: string): string {
    mkdirSync(dir, { recursive: true });
    const filepath = join(dir, filename);
    writeFileSync(filepath, content, 'utf-8');
    return filepath;
}

/** Common action/filler words to skip when generating a folder name fallback */
const FILLER_WORDS = new Set([
    'a', 'an', 'the', 'build', 'create', 'make', 'write', 'design', 'develop',
    'implement', 'generate', 'add', 'new', 'simple', 'basic', 'for', 'with', 'that',
    'using', 'to', 'of', 'in', 'on', 'and', 'or', 'me', 'my', 'i', 'need', 'want',
]);

/** Pick the first meaningful word from the topic slug, skipping filler words */
function smartSlug(topic: string): string {
    const words = slugify(topic).split('-').filter(w => w.length > 1 && !FILLER_WORDS.has(w));
    return words[0] || 'project';
}

/** Ask LLM for a single descriptive word for the topic */
async function getTopicQueryWord(topic: string): Promise<string> {
    try {
        const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
        if (!apiKey) return smartSlug(topic);

        const client = new GoogleGenAI({ apiKey });
        const result = await client.models.generateContent({
            model: 'gemini-1.5-flash',
            contents: [{ parts: [{ text: `Provide a single, descriptive, lowercase alphanumeric word that summarizes this request: "${topic}". Response should ONLY be the word.` }] }]
        });
        const word = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        return word || smartSlug(topic);
    } catch {
        return smartSlug(topic);
    }
}

// Per-stage retry: retries only the failing stage, not the whole pipeline.
async function runWithStageRetry<T>(
    stageName: string,
    fn: () => Promise<T>,
    sendEvent: (data: any) => void,
    maxRetries = 3
): Promise<T> {
    let delay = 8000;
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
        try {
            return await fn();
        } catch (err: any) {
            const msg = String(err?.message || err);
            const isRetryable =
                msg.includes('503') ||
                msg.includes('429') ||
                msg.includes('UNAVAILABLE') ||
                msg.includes('Resource has been exhausted') ||
                msg.includes('fetch failed');

            if (isRetryable && attempt <= maxRetries) {
                const waitSec = Math.round(delay / 1000);
                sendEvent({
                    type: 'log',
                    agent: 'System',
                    message: `⚠️ [${stageName}] hit a temporary error. Retrying in ${waitSec}s (attempt ${attempt}/${maxRetries})...`
                });
                await new Promise(r => setTimeout(r, delay));
                delay = Math.min(delay * 2, 60000);
                sendEvent({ type: 'stage', stage: stageName });
            } else {
                throw err;
            }
        }
    }
    throw new Error(`[${stageName}] All retries exhausted.`);
}

// ─── Build endpoint ───────────────────────────────────────────────────────────

app.post('/api/build', async (req, res) => {
    const { topic, modelConfig } = req.body;
    if (!topic) {
        return res.status(400).json({ error: 'Topic is required' });
    }

    // Set up SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendEvent = (data: any) => {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({ type: 'status', message: '🚀 Starting Archon...' });

    // Prepare query word for output directory
    const queryWord = await getTopicQueryWord(topic);
    const buildDir = join(OUTPUTS_DIR, queryWord);

    sendEvent({ type: 'log', agent: 'System', message: `📁 Output will be saved to: outputs/${queryWord}/` });

    const architect = new ArchitectAgent(modelConfig, queryWord);
    const coder = new CoderAgent(modelConfig, queryWord);
    const tester = new TesterAgent(modelConfig, queryWord);
    const auditor = new AuditorAgent(modelConfig, queryWord);

    const setupLogging = (agent: any, agentName: string) => {
        agent.onLog = (msg: string) => {
            sendEvent({ type: 'log', agent: agentName, message: msg });
        };
        agent.onProviderActive = (provider: string) => {
            sendEvent({ type: 'provider_active', provider });
        };
    };

    setupLogging(architect, 'Architect');
    setupLogging(coder, 'Coder');
    setupLogging(tester, 'Tester');
    setupLogging(auditor, 'Auditor');

    try {
        let currentStage: 'Design' | 'Implementation' | 'Verification' | 'Audit' = 'Design';
        let spec = '';
        let codeReport = '';
        let qaReport = '';
        let auditReport = '';
        let iterationCount = 0;
        const maxIterations = 7;

        let architectInput = topic;
        let coderInput = '';
        let testerInput = '';

        while (iterationCount < maxIterations) {
            iterationCount++;
            sendEvent({ type: 'log', agent: 'System', message: `🔄 Iteration ${iterationCount}/${maxIterations} [Stage: ${currentStage}]` });

            if (currentStage === 'Design') {
                sendEvent({ type: 'status', message: iterationCount === 1 ? '🔔 Notifying Architect Agent...' : '🔄 Architect is clarifying the Spec...' });
                sendEvent({ type: 'stage', stage: 'Design' });
                spec = await runWithStageRetry('Design', () => architect.executeTask(architectInput), sendEvent);

                const isClarificationRequest = /\*{0,2}\[?CLARIFICATION REQUEST FOR USER\]?\*{0,2}/.test(spec);
                if (isClarificationRequest) {
                    sendEvent({ type: 'log', agent: 'System', message: '💡 Architect is waiting for your clarification.' });
                    sendEvent({ type: 'waiting', agent: 'Architect', content: spec });
                    sendEvent({ type: 'done', message: '⏸️ Build paused. Please provide the requested information below.' });
                    return; // Stop the pipeline
                }

                sendEvent({ type: 'result', agent: 'Architect', content: spec });
                saveFile(buildDir, 'spec.md', `# Specification\nTopic: ${topic}\n\n${spec}`);

                currentStage = 'Implementation';
                coderInput = spec;
            }
            else if (currentStage === 'Implementation') {
                sendEvent({ type: 'status', message: iterationCount === 1 ? '🔔 Handing over to Coder Agent...' : '🔄 Coder is fixing bugs/clarifying...' });
                sendEvent({ type: 'stage', stage: 'Implementation' });
                codeReport = await runWithStageRetry('Implementation', () => coder.executeTask(coderInput), sendEvent);

                if (codeReport.includes('[CLARIFICATION REQUEST FOR ARCHITECT]')) {
                    const question = codeReport.split('[CLARIFICATION REQUEST FOR ARCHITECT]')[1].trim();
                    sendEvent({ type: 'log', agent: 'System', message: `❓ Coder requested clarification: "${question.split('\n')[0]}..."` });
                    architectInput = `Clarification requested by Coder on topic "${topic}":\n\nExisting Spec:\n${spec}\n\nQuestions:\n${codeReport}`;
                    currentStage = 'Design';
                    continue;
                }

                sendEvent({ type: 'result', agent: 'Coder', content: codeReport });
                saveFile(buildDir, 'implementation-report.md', `# Implementation Report\n\n${codeReport}`);

                const extractedFiles = extractFilesFromMarkdown(codeReport);
                if (extractedFiles.length > 0) {
                    writeExtractedFiles(join(buildDir, 'coder'), extractedFiles);
                    sendEvent({ type: 'log', agent: 'System', message: `📦 Implementation updated: ${extractedFiles.map(f => f.path).join(', ')}` });
                }

                currentStage = 'Verification';
                testerInput = codeReport;
            }
            else if (currentStage === 'Verification') {
                sendEvent({ type: 'status', message: '🕵️ Tester is verifying the implementation...' });
                sendEvent({ type: 'stage', stage: 'Verification' });
                qaReport = await runWithStageRetry('Verification', () => tester.executeTask(testerInput), sendEvent);

                if (qaReport.includes('[CLARIFICATION REQUEST FOR ARCHITECT]')) {
                    sendEvent({ type: 'log', agent: 'System', message: '❓ Tester requested clarification from Architect.' });
                    architectInput = `Clarification requested by Tester on topic "${topic}":\n\nExisting Spec:\n${spec}\n\nExisting Code:\n${codeReport}\n\nQuestions:\n${qaReport}`;
                    currentStage = 'Design';
                    continue;
                }

                if (qaReport.includes('[BUG REPORT FOR CODER]')) {
                    const issue = qaReport.split('[BUG REPORT FOR CODER]')[1].trim();
                    sendEvent({ type: 'log', agent: 'System', message: `🐞 Bug reported: "${issue.split('\n')[0]}..."` });
                    coderInput = `Bug report from Tester for topic "${topic}":\n\nExisting Spec:\n${spec}\n\nExisting Code:\n${codeReport}\n\nIssues found:\n${qaReport}`;
                    currentStage = 'Implementation';
                    continue;
                }

                sendEvent({ type: 'result', agent: 'Tester', content: qaReport });
                saveFile(buildDir, 'qa-report.md', `# QA Report\n\n${qaReport}`);

                const extractedTests = extractFilesFromMarkdown(qaReport);
                if (extractedTests.length > 0) {
                    writeExtractedFiles(join(buildDir, 'tests'), extractedTests);
                    sendEvent({ type: 'log', agent: 'System', message: `🧪 Tests updated: ${extractedTests.map(f => f.path).join(', ')}` });
                }

                currentStage = 'Audit';
            }
            else if (currentStage === 'Audit') {
                sendEvent({ type: 'status', message: '🕵️ Auditor is performing final Verification review...' });
                sendEvent({ type: 'stage', stage: 'Audit' });

                const auditorInput = `
Stage: Final Audit
Topic: ${topic}
Artifacts to Review:
1. Approved Specification:
${spec}
2. Implementation Report:
${codeReport}
3. QA Report (Tests):
${qaReport}
                `;

                auditReport = await runWithStageRetry('Audit', () => auditor.executeTask(auditorInput), sendEvent);
                saveFile(buildDir, `audit-final-report-${iterationCount}.md`, `# Final Audit Report\n\n${auditReport}`);

                if (auditReport.includes('[AUDIT FAILED]')) {
                    sendEvent({ type: 'log', agent: 'System', message: '❌ Final Audit failed. Returning issues to Coder.' });
                    coderInput = `The Auditor REJECTED the pipeline build. Please fix the implementation based on these issues:\n\n${auditReport}\n\nExisting Code:\n${codeReport}`;
                    currentStage = 'Implementation';
                    continue;
                }

                sendEvent({ type: 'result', agent: 'Auditor', content: auditReport });
                sendEvent({ type: 'log', agent: 'System', message: '✅ Final Audit passed! Build officially signed off.' });
                break; // Build is officially signed off!
            }
        }

        if (iterationCount >= maxIterations) {
            sendEvent({ type: 'log', agent: 'System', message: '⚠️ Max iterations reached. Pipeline halted.' });
        }

        // Save a build index file
        saveFile(buildDir, 'README.md',
            `# Build: ${topic}\nGenerated: ${new Date().toISOString()}\nIterations: ${iterationCount}\n\n` +
            `## Files\n- \`spec.md\` — System specification\n` +
            `- \`implementation-report.md\` — Code report\n` +
            `- \`qa-report.md\` — QA report\n` +
            `- \`coder/\` — Source code package\n` +
            `- \`tests/\` — Test suite package\n`
        );

        sendEvent({ type: 'done', message: `🏁 Pipeline complete! Deliverables saved to: outputs/${queryWord}/` });
    } catch (error: any) {
        sendEvent({ type: 'error', message: error.message });
    } finally {
        res.end();
    }
});

// ─── List past builds ─────────────────────────────────────────────────────────
app.get('/api/builds', (_req, res) => {
    try {
        const dirs = readdirSync(OUTPUTS_DIR)
            .filter((d: string) => statSync(join(OUTPUTS_DIR, d)).isDirectory())
            .sort()
            .reverse();
        res.json({ builds: dirs });
    } catch {
        res.json({ builds: [] });
    }
});

app.listen(port, () => {
    console.log(`Archon server running at http://localhost:${port}`);
    console.log(`Deliverables will be saved to: ${OUTPUTS_DIR}`);
});
