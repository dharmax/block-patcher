import {readFile, writeFile} from 'node:fs/promises'

/**
 * Unified Patch Engine
 * Implements a strict SEARCH/REPLACE block protocol for surgical code edits.
 */

export interface PatchBlock {
    file: string | null
    search: string
    replace: string
}

export interface PatchResult {
    ok: boolean
    file?: string | null | undefined
    method?: 'exact' | 'whitespace_flexible' | 'trimmed_line' | undefined
    error?: string | undefined
}

export interface ApplyPatchOutput {
    content: string
    summary: PatchResult[]
    allApplied: boolean
}

export interface ApplyPatchToFilesOutput {
    files: Record<string, string>
    summary: PatchResult[]
    allApplied: boolean
}

/**
 * Parses text containing SEARCH/REPLACE blocks (supporting 3 to 8 angle brackets,
 * optional File: headers, and markdown code fence wrappers).
 */
export function parsePatch(text: string): PatchBlock[] {
    const blocks: PatchBlock[] = []
    if (!text || typeof text !== 'string')
        return blocks

    // Normalize markdown fences that wrap search/replace blocks
    const cleanText = text.replace(/```(?:patch|diff)?\r?\n([\s\S]*?)```/g, '$1')

    // Matches:
    // Optional (File: <path> or *** <path> or --- <path>)
    // <<<<+ SEARCH
    // <search content>
    // ====+[ REPLACE]?
    // <replace content>
    // >>>>+[ REPLACE]?
    const regex = /(?:(?:(?:File|file):\s*|[*-]{3}\s+)([^\r\n]+)\r?\n)?<{3,8}\s*SEARCH[^\r\n]*\r?\n([\s\S]*?)\r?\n={3,8}(?:\s*REPLACE)?\r?\n([\s\S]*?)\r?\n>{3,8}(?:\s*REPLACE)?/g
    let match: RegExpExecArray | null

    while ((match = regex.exec(cleanText)) !== null) {
        const rawFile = match[1] ? match[1].trim().replace(/^["'`]|["'`]$/g, '') : null
        blocks.push({
            file: rawFile,
            search: match[2] ?? '',
            replace: match[3] ?? '',
        })
    }

    return blocks
}

/**
 * Applies a set of patch blocks to the given content string.
 */
export function applyPatch(content: string, blocks: PatchBlock[]): ApplyPatchOutput {
    let result = normalizeNewlines(content)
    const results: PatchResult[] = []

    for (const block of blocks) {
        const file = block.file
        const search = normalizeNewlines(block.search)
        const replace = normalizeNewlines(block.replace)

        if (!search && !replace) {
            results.push({ok: true, file, method: 'exact'})
            continue
        }

        // 1. Exact match
        if (result.includes(search)) {
            result = result.replace(search, replace)
            results.push({ok: true, file, method: 'exact'})
            continue
        }

        // 2. Whitespace-flexible fuzzy match (handles indentation differences)
        const fuzzySearchPattern = escapeRegExp(search)
            .split(/\r?\n/)
            .map(line => line.trim() === '' ? '\\s*' : line.trim().replace(/\s+/g, '\\s+'))
            .join('\\r?\\n\\s*')

        const fuzzyRegex = new RegExp(fuzzySearchPattern, 'm')
        if (fuzzyRegex.test(result)) {
            result = result.replace(fuzzyRegex, replace)
            results.push({ok: true, file, method: 'whitespace_flexible'})
            continue
        }

        // 3. Trimmed lines match (ignoring leading/trailing blank lines in search block)
        const trimmedSearch = search.trim()
        if (trimmedSearch && result.includes(trimmedSearch)) {
            result = result.replace(trimmedSearch, replace.trim())
            results.push({ok: true, file, method: 'trimmed_line'})
            continue
        }

        results.push({
            ok: false,
            file,
            error: `SEARCH block not found in target content${file ? ` for ${file}` : ''}.`,
        })
    }

    return {
        content: result,
        summary: results,
        allApplied: results.length > 0 && results.every(r => r.ok),
    }
}

/**
 * Applies patches across a dictionary of in-memory files.
 */
export function applyPatchToFiles(
    files: Record<string, string>,
    patchText: string | PatchBlock[],
): ApplyPatchToFilesOutput {
    const blocks = typeof patchText === 'string' ? parsePatch(patchText) : patchText
    const updatedFiles: Record<string, string> = {...files}
    const summary: PatchResult[] = []

    // Group blocks by file
    const fileBlocksMap = new Map<string, PatchBlock[]>()
    const globalBlocks: PatchBlock[] = []

    for (const block of blocks) {
        if (block.file) {
            const list = fileBlocksMap.get(block.file) ?? []
            list.push(block)
            fileBlocksMap.set(block.file, list)
        } else {
            globalBlocks.push(block)
        }
    }

    for (const [filePath, fileBlocks] of fileBlocksMap.entries()) {
        const currentContent = updatedFiles[filePath]
        if (currentContent === undefined) {
            summary.push({
                ok: false,
                file: filePath,
                error: `File "${filePath}" not found in provided files dictionary.`,
            })
            continue
        }

        const res = applyPatch(currentContent, fileBlocks)
        updatedFiles[filePath] = res.content
        summary.push(...res.summary)
    }

    // Apply global blocks to first file if only one file exists
    if (globalBlocks.length > 0) {
        const fileKeys = Object.keys(updatedFiles)
        if (fileKeys.length === 1) {
            const onlyKey = fileKeys[0]!
            const res = applyPatch(updatedFiles[onlyKey]!, globalBlocks)
            updatedFiles[onlyKey] = res.content
            summary.push(...res.summary)
        } else {
            for (const _gb of globalBlocks) {
                summary.push({
                    ok: false,
                    file: null,
                    error: 'Patch block does not specify a target File: and multiple files are present.',
                })
            }
        }
    }

    return {
        files: updatedFiles,
        summary,
        allApplied: summary.length > 0 && summary.every(s => s.ok),
    }
}

/**
 * Reads a file from disk, applies matching blocks from patchText, and writes back if successful.
 */
export async function applyPatchToFile(
    filePath: string,
    patchText: string | PatchBlock[],
): Promise<ApplyPatchOutput> {
    const rawContent = await readFile(filePath, 'utf-8')
    const blocks = typeof patchText === 'string' ? parsePatch(patchText) : patchText

    // Filter to blocks matching this file or with no file specified
    const matchingBlocks = blocks.filter(b => !b.file || b.file === filePath || filePath.endsWith(b.file))
    const result = applyPatch(rawContent, matchingBlocks)

    if (result.allApplied)
        await writeFile(filePath, result.content, 'utf-8')

    return result
}

function normalizeNewlines(str: string): string {
    return str.replace(/\r\n/g, '\n')
}

function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
