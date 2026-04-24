/**
 * Unified Patch Engine
 * Implements a strict SEARCH/REPLACE block protocol for surgical code edits.
 */

export interface PatchBlock {
  file: string | null;
  search: string;
  replace: string;
}

export interface PatchResult {
  ok: boolean;
  method?: "exact" | "fuzzy";
  error?: string;
}

export interface ApplyPatchOutput {
  content: string;
  summary: PatchResult[];
  allApplied: boolean;
}

/**
 * Parses a text containing SEARCH/REPLACE blocks.
 */
export function parsePatch(text: string): PatchBlock[] {
  const blocks: PatchBlock[] = [];
  const regex = /(?:File:\s*([^\r\n]+)\r?\n)?<<<< SEARCH\r?\n([\s\S]*?)\r?\n====\r?\n([\s\S]*?)\r?\n>>>>/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    blocks.push({
      file: match[1] ? match[1].trim() : null,
      search: match[2],
      replace: match[3]
    });
  }

  return blocks;
}

/**
 * Applies a set of patch blocks to the given content.
 */
export function applyPatch(content: string, blocks: PatchBlock[]): ApplyPatchOutput {
  let result = content;
  const results: PatchResult[] = [];

  for (const block of blocks) {
    const searchTrimmed = block.search.trim();
    if (!searchTrimmed && !block.search) {
       // Allow empty search only if explicitly empty, but usually we want something.
       // The original JS had .trim() check.
       if (block.search === "") {
         // Maybe append? For now, following original logic.
         continue;
       }
       continue;
    }

    // Attempt exact match first
    if (result.includes(block.search)) {
      result = result.replace(block.search, block.replace);
      results.push({ ok: true, method: "exact" });
      continue;
    }

    // Attempt whitespace-insensitive fuzzy match
    const fuzzySearch = escapeRegExp(block.search).replace(/\s+/g, "\\s+");
    const fuzzyRegex = new RegExp(fuzzySearch, "m");
    
    if (fuzzyRegex.test(result)) {
      result = result.replace(fuzzyRegex, block.replace);
      results.push({ ok: true, method: "fuzzy" });
    } else {
      results.push({ ok: false, error: "Block not found in content." });
    }
  }

  return {
    content: result,
    summary: results,
    allApplied: results.every(r => r.ok)
  };
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
