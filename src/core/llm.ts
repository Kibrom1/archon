import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import dotenv from 'dotenv';

dotenv.config();

// ─── Provider abstraction ────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function isQuotaError(err: any): boolean {
    const msg = String(err?.message || err);
    return (
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('Resource has been exhausted') ||
        msg.includes('fetch failed') ||
        msg.includes('overloaded')
    );
}

// ─── Gemini provider ─────────────────────────────────────────────────────────

function getGeminiClient() {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is not set');
    return new GoogleGenAI({ apiKey });
}

async function callGemini(params: {
    systemInstruction: string;
    tools: any;
    contents: any;
}): Promise<string> {
    const client = getGeminiClient();
    let response = await client.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: params.contents,
        config: {
            systemInstruction: params.systemInstruction,
            tools: params.tools,
        },
    });

    if (!response.candidates?.length) throw new Error('No candidates from Gemini');
    let message = response.candidates[0].content;
    if (!message) throw new Error('Empty message from Gemini');

    // Function calling loop
    while (message.parts?.some((p: any) => p.functionCall)) {
        // We can't easily forward tool results to the caller here,
        // so for the fallback layer we just extract the text if any.
        break;
    }

    return message.parts?.find((p: any) => p.text)?.text || '';
}

// ─── OpenAI provider ─────────────────────────────────────────────────────────

function getOpenAIClient() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
    return new OpenAI({ apiKey });
}

async function callOpenAI(params: {
    systemInstruction: string;
    task: string;
}): Promise<string> {
    const client = getOpenAIClient();
    const completion = await client.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.task },
        ],
        max_tokens: 4096,
    });
    return completion.choices[0]?.message?.content || 'No response from OpenAI';
}

// ─── Export getGenAIClient for backward-compat (used by BaseAgent via Gemini) ─

export function getGenAIClient() {
    return getGeminiClient();
}

// ─── Multi-provider generateContent with Gemini-first, OpenAI fallback ────────

export async function generateWithFallback(
    params: {
        systemInstruction: string;
        geminiTools: any;
        geminiContents: any;
        // Plain text version for OpenAI (no tool calls)
        taskText: string;
    },
    log: (msg: string) => void,
    maxRetries = 3
): Promise<{ text: string; provider: 'gemini' | 'openai'; rawResponse?: any }> {
    let delay = 8000;
    let openaiAttempted = false;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
        // ── Try Gemini ──────────────────────────────────────────────────────────
        try {
            const client = getGeminiClient();
            const response = await client.models.generateContent({
                model: 'gemini-2.0-flash',
                contents: params.geminiContents,
                config: {
                    systemInstruction: params.systemInstruction,
                    tools: params.geminiTools,
                },
            });
            return { text: '', provider: 'gemini', rawResponse: response };
        } catch (err: any) {
            if (!isQuotaError(err)) throw err; // non-quota errors bubble up immediately

            log(`⚠️ Gemini quota/error (attempt ${attempt}): ${err.message}`);
        }

        // ── Gemini quota hit: try OpenAI once before retrying ─────────────────
        if (!openaiAttempted && process.env.OPENAI_API_KEY) {
            openaiAttempted = true;
            log(`🔄 Gemini unavailable — trying OpenAI fallback...`);
            try {
                const text = await callOpenAI({
                    systemInstruction: params.systemInstruction,
                    task: params.taskText,
                });
                log(`✅ OpenAI responded successfully.`);
                return { text, provider: 'openai' };
            } catch (oaiErr: any) {
                log(`⚠️ OpenAI also failed: ${oaiErr.message}. Will retry Gemini...`);
            }
        }

        if (attempt > maxRetries) break;

        const waitSec = Math.round(delay / 1000);
        log(`⏳ Retrying Gemini in ${waitSec}s (attempt ${attempt}/${maxRetries})...`);
        await sleep(delay);
        delay = Math.min(delay * 2, 60000);
    }

    throw new Error('Both Gemini and OpenAI failed after all retries.');
}
