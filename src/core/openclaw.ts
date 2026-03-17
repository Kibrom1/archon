import dotenv from 'dotenv';

dotenv.config();

const GATEWAY_URL = process.env.OPENCLAW_GATEWAY_URL || 'http://localhost:18789';
const TOKEN = process.env.OPENCLAW_TOKEN || '';

export interface ToolInvokeResult {
    ok: boolean;
    result?: any;
    error?: {
        type: string;
        message: string;
    };
}

export async function invokeTool(tool: string, args: Record<string, any> = {}, action?: string): Promise<any> {
    const url = `${GATEWAY_URL.replace(/\/$/, '')}/tools/invoke`;

    console.log(`[OpenClaw] Invoking tool: ${tool}${action ? `:${action}` : ''}`);

    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${TOKEN}`,
        },
        body: JSON.stringify({
            tool,
            action,
            args,
        }),
    });

    if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        throw new Error(`OpenClaw tool invocation failed: ${response.status} ${errorBody.error?.message || response.statusText}`);
    }

    const data = (await response.json()) as ToolInvokeResult;
    if (!data.ok) {
        throw new Error(`OpenClaw tool error: ${data.error?.message || 'Unknown error'}`);
    }

    return data.result;
}
