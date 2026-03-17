import { mkdirSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';

/**
 * Represents a single extracted file from a markdown document.
 */
export interface ExtractedFile {
    /** Relative path of the file (e.g., "src/index.ts") */
    path: string;
    /** Source language / extension hint (e.g., "typescript") */
    language: string;
    /** Full content of the file */
    content: string;
}

/**
 * Parses a markdown string and extracts fenced code blocks that are
 * associated with a file path.
 *
 * A file path is detected in the heading immediately above a code block,
 * or inside the opening fence as a comment, using these patterns:
 *
 *   ### src/index.ts          ← H3 heading with a path-like value
 *   #### src/index.ts         ← H4 heading with a path-like value
 *   **`src/index.ts`**        ← bold+backtick label
 *   // src/index.ts           ← first-line comment inside the block
 *   # src/index.ts            ← first-line hash comment inside the block
 *
 * Blocks without a detectable file path are skipped.
 */
export function extractFilesFromMarkdown(markdown: string): ExtractedFile[] {
    const files: ExtractedFile[] = [];
    const lines = markdown.split('\n');

    let i = 0;
    let lastHeading = '';

    while (i < lines.length) {
        const line = lines[i].trim();

        // Opening fence:  ```typescript or indented ```typescript
        const fenceMatch = lines[i].match(/^\s*(`{3,}|~{3,})(\w*)\s*$/);

        // 1. Look for a file path pattern in a heading or strong label
        // Matches: "### src/index.ts", "**src/index.ts**", "File: index.ts"
        const pathMatch = line.match(/^(?:File:\s*|#+\s*|\*\*?)(?:[`*]*)([a-zA-Z0-9_./-]{2,}\.[a-zA-Z0-9]{1,10})(?:[`*]*)/i);

        if (pathMatch && looksLikeFilePath(pathMatch[1])) {
            lastHeading = pathMatch[1];
            // If it's a heading-like line, consume it and move on
            if (line.startsWith('#') || line.startsWith('*') || line.toLowerCase().startsWith('file:')) {
                i++;
                continue;
            }
        } else if (line.length > 0 && !fenceMatch) {
            // If we hit regular text (that isn't a code fence), clear the last heading so it doesn't bleed.
            lastHeading = '';
        }

        // Opening fence:  ```typescript or indented ```typescript
        if (fenceMatch) {
            const fence = fenceMatch[1];
            const language = fenceMatch[2] || 'text';
            i++;

            const blockLines: string[] = [];
            while (i < lines.length && !lines[i].trim().startsWith(fence)) {
                // Strip nested triple dots / fences if the agent included them erroneously
                const line = lines[i];
                if (line.trim().startsWith('```') || line.trim().startsWith('~~~')) {
                    i++;
                    continue;
                }
                blockLines.push(line);
                i++;
            }
            if (i < lines.length) i++; // skip closing fence

            if (blockLines.length === 0) continue;

            // 3. Look for path in first-line comment inside the block
            let filePath = lastHeading;
            const firstLine = blockLines[0].trim();
            const inlinePathMatch =
                firstLine.match(/^\/\/\s*([^\s]+\.[a-zA-Z0-9]+)\s*$/) ||
                firstLine.match(/^#\s*([^\s]+\.[a-zA-Z0-9]+)\s*$/);

            if (inlinePathMatch && looksLikeFilePath(inlinePathMatch[1])) {
                filePath = inlinePathMatch[1];
                blockLines.shift();
            }

            // 4. Sanity Check: If the block contains too many markdown headers or bold blocks, 
            // it's likely the agent dumped a whole report into one code block.
            const content = blockLines.join('\n').trimEnd();
            const containsMarkdownBleed =
                (content.match(/^#{2,4}\s+/gm) || []).length > 2 ||
                (content.match(/\*\*.*\*\*/g) || []).length > 5;

            if (!filePath || isJsonDependencyBlock(language, blockLines) || containsMarkdownBleed) {
                lastHeading = '';
                continue;
            }

            // Clean up the path: strip redundant prefixes like 'coder/' or 'tests/' 
            // if the agent included them but we are already saving to that folder.
            let cleanPath = filePath.replace(/^\//, '');
            while (cleanPath.startsWith('coder/')) cleanPath = cleanPath.substring(6);
            while (cleanPath.startsWith('tests/')) cleanPath = cleanPath.substring(6);

            files.push({
                path: cleanPath,
                language,
                content: content,
            });

            lastHeading = ''; // consumed
            continue;
        }

        i++;
    }

    return files;
}

/** Write extracted files to a root directory, creating subdirectories as needed. */
export function writeExtractedFiles(outputDir: string, files: ExtractedFile[]): string[] {
    const written: string[] = [];
    for (const file of files) {
        const fullPath = join(outputDir, file.path);
        mkdirSync(dirname(fullPath), { recursive: true });
        writeFileSync(fullPath, file.content + '\n', 'utf-8');
        written.push(fullPath);
    }
    return written;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Returns true if the string looks like a relative file path (has an extension, no URL). */
function looksLikeFilePath(s: string): boolean {
    if (!s) return false;
    if (s.startsWith('http') || s.startsWith('www.')) return false;
    // Must contain at least one dot and a reasonable extension
    return /^[a-zA-Z0-9_./-]+\.[a-zA-Z0-9]{1,10}$/.test(s) && !s.includes(' ');
}

/**
 * Skip pure JSON blocks that look like snippet dependency objects
 * rather than full standalone files (e.g., an inline "dependencies" section).
 */
function isJsonDependencyBlock(language: string, lines: string[]): boolean {
    if (!['json', 'jsonc'].includes(language.toLowerCase())) return false;
    const joined = lines.join('\n').trim();
    // It's a real file if it starts with `{` and contains `"name"` or `"version"`
    // AND the path is package.json — handled by looksLikeFilePath + heading
    // Here we skip blocks that are clearly just dependency sub-objects (no outer keys like name/version)
    const hasNameOrVersion = joined.includes('"name"') || joined.includes('"version"');
    return !hasNameOrVersion;
}
