import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import dotenv from 'dotenv';
import { invokeTool } from '../core/openclaw.js';
dotenv.config();
// ─── Helpers ─────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function isQuotaError(err) {
    const msg = String(err?.message || err);
    return (msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('Resource has been exhausted') ||
        msg.includes('fetch failed') ||
        msg.includes('overloaded') ||
        msg.includes('quota'));
}
// ─── Clients ──────────────────────────────────────────────────────────────────
function getGeminiClient() {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey)
        throw new Error('GEMINI_API_KEY is not set');
    return new GoogleGenAI({ apiKey });
}
function getOpenAIClient() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey)
        throw new Error('OPENAI_API_KEY is not set');
    return new OpenAI({ apiKey });
}
function getClaudeClient() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey)
        throw new Error('ANTHROPIC_API_KEY is not set');
    return new Anthropic({ apiKey });
}
/** Returns an OpenAI client pointed at the local Ollama server. */
function getOllamaClient() {
    const baseURL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
    return new OpenAI({
        baseURL: `${baseURL}/v1`,
        apiKey: 'ollama', // Ollama ignores this but the SDK requires a non-empty value
    });
}
function getOllamaModel() {
    return process.env.OLLAMA_MODEL || 'qwen2.5-coder:7b';
}
// ─── BaseAgent ────────────────────────────────────────────────────────────────
export class BaseAgent {
    onLog;
    onProviderActive;
    modelConfig;
    constructor(modelConfig) {
        this.modelConfig = modelConfig;
    }
    notifyProviderActive(provider) {
        if (this.onProviderActive)
            this.onProviderActive(provider);
    }
    log(msg) {
        console.log(msg);
        if (this.onLog)
            this.onLog(msg);
    }
    /**
     * Core generation with 4-provider fallback chain:
     *   1. Gemini  (primary, full tool-calling)
     *   2. OpenAI  gpt-4o-mini  (cloud fallback #1)
     *   3. Claude  claude-3-haiku (cloud fallback #2)
     *   4. Ollama  local model   (local fallback — no quota, fully offline)
     *   5. Retry Gemini with exponential backoff
     */
    async generate(geminiContents, geminiTools, taskText, maxRetries = 3) {
        let delay = 8000;
        // If a manual modelConfig is provided, prioritize it and disable falling back to others.
        if (this.modelConfig) {
            const { provider, model, apiKey } = this.modelConfig;
            this.log(`🎯 Using manual model config: ${provider} [${model}]`);
            try {
                if (provider === 'gemini') {
                    this.notifyProviderActive('gemini');
                    const client = apiKey ? new GoogleGenAI({ apiKey }) : getGeminiClient();
                    const response = await client.models.generateContent({
                        model: model || 'gemini-2.0-flash',
                        contents: geminiContents,
                        config: { systemInstruction: this.systemInstruction, tools: geminiTools },
                    });
                    if (!response.candidates?.length)
                        throw new Error('No candidates from Gemini');
                    return { response, provider: 'gemini' };
                }
                else if (provider === 'openai') {
                    this.notifyProviderActive('openai');
                    const oai = apiKey ? new OpenAI({ apiKey }) : getOpenAIClient();
                    const completion = await oai.chat.completions.create({
                        model: model || 'gpt-4o-mini',
                        messages: [
                            { role: 'system', content: this.systemInstruction },
                            { role: 'user', content: taskText },
                        ],
                        max_tokens: 4096,
                    });
                    return { fallbackText: completion.choices[0]?.message?.content || '', provider: 'openai' };
                }
                else if (provider === 'claude') {
                    this.notifyProviderActive('claude');
                    const claude = apiKey ? new Anthropic({ apiKey }) : getClaudeClient();
                    const message = await claude.messages.create({
                        model: model || 'claude-3-haiku-20240307',
                        max_tokens: 4096,
                        system: this.systemInstruction,
                        messages: [{ role: 'user', content: taskText }],
                    });
                    const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
                    return { fallbackText: text, provider: 'claude' };
                }
                else if (provider === 'ollama') {
                    this.notifyProviderActive('ollama');
                    const ollama = getOllamaClient(); // Ollama is local, usually doesn't need key
                    const completion = await ollama.chat.completions.create({
                        model: model || getOllamaModel(),
                        messages: [
                            { role: 'system', content: this.systemInstruction },
                            { role: 'user', content: taskText },
                        ],
                        stream: false,
                    });
                    return { fallbackText: completion.choices[0]?.message?.content || '', provider: 'ollama' };
                }
            }
            catch (err) {
                this.log(`❌ Manual config failed: ${err.message}`);
                throw err; // Don't fall back if user explicitly chose a model
            }
        }
        let openaiAttempted = false;
        let claudeAttempted = false;
        let ollamaAttempted = false;
        for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
            // ── 1. Try Gemini ──────────────────────────────────────────────────
            try {
                this.notifyProviderActive('gemini');
                const client = getGeminiClient();
                const response = await client.models.generateContent({
                    model: 'gemini-2.0-flash',
                    contents: geminiContents,
                    config: { systemInstruction: this.systemInstruction, tools: geminiTools },
                });
                if (!response.candidates?.length)
                    throw new Error('No candidates from Gemini');
                if (!response.candidates[0].content)
                    throw new Error('Empty content from Gemini');
                return { response, provider: 'gemini' };
            }
            catch (err) {
                if (!isQuotaError(err))
                    throw err;
                this.log(`⚠️ Gemini unavailable (attempt ${attempt}): ${err.message}`);
            }
            // ── 2. Try OpenAI ─────────────────────────────────────────────────
            if (!openaiAttempted && process.env.OPENAI_API_KEY) {
                openaiAttempted = true;
                this.notifyProviderActive('openai');
                this.log(`🔄 Switching to OpenAI (Fallback #1)...`);
                try {
                    const oai = getOpenAIClient();
                    const completion = await oai.chat.completions.create({
                        model: 'gpt-4o-mini',
                        messages: [
                            { role: 'system', content: this.systemInstruction },
                            { role: 'user', content: taskText },
                        ],
                        max_tokens: 4096,
                    });
                    const text = completion.choices[0]?.message?.content || 'No response from OpenAI';
                    this.log(`✅ OpenAI responded successfully.`);
                    return { fallbackText: text, provider: 'openai' };
                }
                catch (oaiErr) {
                    this.log(`⚠️ OpenAI failed: ${oaiErr.message}`);
                }
            }
            // ── 3. Try Claude ─────────────────────────────────────────────────
            if (!claudeAttempted && process.env.ANTHROPIC_API_KEY) {
                claudeAttempted = true;
                this.notifyProviderActive('claude');
                this.log(`🔄 Switching to Claude (Fallback #2)...`);
                try {
                    const claude = getClaudeClient();
                    const message = await claude.messages.create({
                        model: 'claude-3-haiku-20240307',
                        max_tokens: 4096,
                        system: this.systemInstruction,
                        messages: [{ role: 'user', content: taskText }],
                    });
                    const text = message.content
                        .filter(b => b.type === 'text')
                        .map(b => b.text)
                        .join('\n');
                    this.log(`✅ Claude responded successfully.`);
                    return { fallbackText: text, provider: 'claude' };
                }
                catch (claudeErr) {
                    this.log(`⚠️ Claude failed: ${claudeErr.message}`);
                }
            }
            // ── 4. Try Ollama (local) ─────────────────────────────────────────
            if (!ollamaAttempted) {
                ollamaAttempted = true;
                this.notifyProviderActive('ollama');
                const model = getOllamaModel();
                this.log(`🏠 Switching to local Ollama (${model}) (Fallback #3)...`);
                try {
                    const ollama = getOllamaClient();
                    const completion = await ollama.chat.completions.create({
                        model,
                        messages: [
                            { role: 'system', content: this.systemInstruction },
                            { role: 'user', content: taskText },
                        ],
                        // Longer timeout for local inference
                        stream: false,
                    });
                    const text = completion.choices[0]?.message?.content || 'No response from Ollama';
                    this.log(`✅ Ollama (${model}) responded successfully.`);
                    return { fallbackText: text, provider: 'ollama' };
                }
                catch (ollamaErr) {
                    const hint = ollamaErr.message?.includes('ECONNREFUSED')
                        ? ' (Is Ollama running? Try: ollama serve)'
                        : '';
                    this.log(`⚠️ Ollama failed: ${ollamaErr.message}${hint}`);
                }
            }
            if (attempt > maxRetries)
                break;
            // ── 5. Retry Gemini with backoff ───────────────────────────────────
            const waitSec = Math.round(delay / 1000);
            this.log(`⏳ Retrying Gemini in ${waitSec}s (attempt ${attempt}/${maxRetries})...`);
            await sleep(delay);
            delay = Math.min(delay * 2, 60000);
        }
        throw new Error('All providers failed (Gemini, OpenAI, Claude, Ollama). Check your keys and ensure Ollama is running.');
    }
    async executeTask(task) {
        this.log(`\n=== [${this.name}] Starting Task ===`);
        this.log(`Task: ${task.slice(0, 200)}${task.length > 200 ? '...' : ''}`);
        const geminiTools = this.tools.length > 0 ? [{
                functionDeclarations: this.tools.map(t => ({
                    name: t.name,
                    description: t.description,
                    parameters: t.parameters,
                }))
            }] : undefined;
        let result = await this.generate(task, geminiTools, task);
        if (result.provider !== 'gemini') {
            this.log(`=== [${this.name}] Task Completed (via ${result.provider}) ===\n`);
            return result.fallbackText;
        }
        let message = result.response.candidates[0].content;
        // Gemini function-calling loop
        while (message.parts?.some((p) => p.functionCall)) {
            const toolResults = [];
            for (const part of message.parts || []) {
                if (part.functionCall) {
                    const { name, args } = part.functionCall;
                    this.log(`[Tool] Calling ${name}...`);
                    try {
                        const toolResult = await invokeTool(name, args);
                        this.log(`[Tool] ${name} executed successfully.`);
                        toolResults.push({ functionResponse: { name, response: { result: toolResult } } });
                    }
                    catch (error) {
                        this.log(`[Error] Tool ${name} failed: ${error.message}`);
                        toolResults.push({ functionResponse: { name, response: { error: error.message } } });
                    }
                }
            }
            const toolContents = [
                { role: 'user', parts: [{ text: task }] },
                { role: 'model', parts: message.parts },
                { role: 'user', parts: toolResults },
            ];
            result = await this.generate(toolContents, geminiTools, task);
            if (result.provider !== 'gemini') {
                this.log(`=== [${this.name}] Task Completed (via ${result.provider}) ===\n`);
                return result.fallbackText;
            }
            message = result.response.candidates[0].content;
        }
        const finalResult = message.parts?.find((p) => p.text)?.text || 'No text response received.';
        this.log(`=== [${this.name}] Task Completed ===\n`);
        return finalResult;
    }
}
