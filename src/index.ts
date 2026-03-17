import { ArchitectAgent } from './agents/architect.js';
import { CoderAgent } from './agents/coder.js';
import { TesterAgent } from './agents/tester.js';
import { AuditorAgent } from './agents/auditor.js';
import { extractFilesFromMarkdown, writeExtractedFiles } from './core/codeExtractor.js';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { mkdirSync } from 'fs';

dotenv.config();

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const OUTPUTS_DIR = join(PROJECT_ROOT, 'outputs', 'CLI_run');

async function main() {
    const topic = process.argv[2] || 'A simple personal task manager with a SQLite database';

    console.log(`🚀 Starting Generic Builder CLI...`);
    console.log(`Topic: ${topic}\n`);

    mkdirSync(OUTPUTS_DIR, { recursive: true });
    console.log(`📁 Output will be saved to: ${OUTPUTS_DIR}\n`);

    // The CLI run outputs to "CLI_run" folder to avoid colliding with the web UI's dynamic folders unless specified
    const architect = new ArchitectAgent(undefined, 'CLI_run');
    const coder = new CoderAgent(undefined, 'CLI_run');
    const tester = new TesterAgent(undefined, 'CLI_run');
    const auditor = new AuditorAgent(undefined, 'CLI_run');

    try {
        // Stage 1: Design Phase
        console.log('🔄 Architect is designing the Spec...');
        const spec = await architect.executeTask(topic);
        console.log('\n--- ARCHITECT SPECIFICATION ---');
        console.log(spec);
        console.log('-------------------------------\n');

        if (/\*{0,2}\[?CLARIFICATION REQUEST FOR USER\]?\*{0,2}/.test(spec)) {
            console.log('\n⚠️ Architect requires clarification. Please update your prompt and run again.');
            process.exit(0);
        }

        // Stage 2: Implementation Phase
        console.log('🔄 Coder is implementing the Spec...');
        const codeReport = await coder.executeTask(spec);
        console.log('\n--- CODER COMPLETION REPORT ---');
        console.log(codeReport);
        console.log('-------------------------------\n');

        const extractedFiles = extractFilesFromMarkdown(codeReport);
        if (extractedFiles.length > 0) {
            writeExtractedFiles(join(OUTPUTS_DIR, 'coder'), extractedFiles);
            console.log(`\n📦 Implementation saved to: ${join(OUTPUTS_DIR, 'coder')}`);
        }

        // Stage 3: Verification Phase
        console.log('🕵️ Tester is verifying the implementation...');
        const qaReport = await tester.executeTask(codeReport);
        console.log('\n--- TESTER QA REPORT ---');
        console.log(qaReport);
        console.log('-------------------------------\n');

        const extractedTests = extractFilesFromMarkdown(qaReport);
        if (extractedTests.length > 0) {
            writeExtractedFiles(join(OUTPUTS_DIR, 'tests'), extractedTests);
            console.log(`\n🧪 Tests saved to: ${join(OUTPUTS_DIR, 'tests')}`);
        }

        // Stage 4: Audit Phase
        console.log('🕵️ Auditor is performing final review...');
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
        const auditReport = await auditor.executeTask(auditorInput);
        console.log('\n--- FINAL AUDIT REPORT ---');
        console.log(auditReport);
        console.log('-------------------------------\n');

        if (auditReport.includes('[AUDIT FAILED]')) {
            console.log('\n❌ Final Audit failed.');
            process.exit(1);
        }

        console.log('\n✅ Generic Builder pipeline completed successfully!');
    } catch (error: any) {
        console.error('\n❌ An error occurred during the builder process:');
        console.error(error.message);
        process.exit(1);
    }
}

main();
