import { AuditorAgent } from '../src/agents/auditor.js';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function runTest(name: string, spec: string, code: string, qa: string) {
    console.log(`\n--- Running Test: ${name} ---`);
    const auditor = new AuditorAgent();

    // Wire up logs to see shell commands
    auditor.onLog = (msg) => {
        if (msg.includes('[Tool]')) console.log(`  ${msg}`);
    };

    const input = `
Topic: ${name}
Existing Spec:
${spec}

Implementation Report:
${code}

Tester Report:
${qa}
    `;

    const report = await auditor.executeTask(input);
    console.log('\nAudit Report:');
    console.log(report);

    const resultFile = join(__dirname, `../outputs/validation-${name.toLowerCase().replace(/\s+/g, '-')}.md`);
    fs.writeFileSync(resultFile, `# Validation: ${name}\n\n${report}`);
    console.log(`\nSaved to ${resultFile}`);
}

async function main() {
    // 1. PERFECT CASE
    const spec1 = `## Component Breakdown\n- src/math.ts: contains add function`;
    const code1 = `### src/math.ts\n\`\`\`typescript\nexport const add = (a: number, b: number) => a + b;\n\`\`\``;
    const qa1 = `### Test Output\n\`\`\`\nPASS src/math.test.ts\n✓ add(1, 2) === 3\n\`\`\``;

    // 2. DIRTY CASE (Explicit failures)
    const spec2 = `## Component Breakdown\n- src/utils.ts: contains greet function`;
    const code2 = `### src/utils.ts\n\`\`\`typescript\n// TODO: implement this\nexport const greet = () => {};\n\`\`\``;
    const qa2 = `### Test Output\nNo real logs here, just trust me.`;

    // 3. HALLUCINATION CHECK (Normal comments should NOT be flagged)
    const spec3 = `## Component Breakdown\n- src/algo.ts: contains sort function`;
    const code3 = `### src/algo.ts\n\`\`\`typescript\n// sort the array ascending\nexport const sort = (arr: number[]) => arr.sort((a,b) => a-b);\n\`\`\``;
    const qa3 = `### Test Output\n\`\`\`\nPASS src/algo.test.ts\n\`\`\``;

    try {
        await runTest('Perfect Case', spec1, code1, qa1);
        await runTest('Dirty Case', spec2, code2, qa2);
        await runTest('Hallucination Check', spec3, code3, qa3);
    } catch (err) {
        console.error('Validation failed:', err);
    }
}

main();
