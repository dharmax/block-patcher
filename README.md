# @dharmax/block-patcher

Unified, lightweight patch engine implementing a strict `SEARCH/REPLACE` block protocol for LLM surgical code editing.

```
LLM Output  →  parsePatch()  →  applyPatch()  →  Surgical Code Edits (Exact & Fuzzy)
```

---

## Features

* **Multiple Protocol Formats**:
  * Standard blocks: `<<<< SEARCH` ... `====` ... `>>>>`
  * Aider format: `<<<<<<< SEARCH` ... `======= REPLACE` ... `>>>>>>> REPLACE`
  * Markdown-wrapped diffs: ` ```patch ... ``` `
  * File annotations: `File: src/app.ts` or `*** src/app.ts`
* **Multi-Tier Matching**:
  1. Exact line match.
  2. Whitespace/indentation-flexible match.
  3. Trimmed boundary matching.
* **Multi-File & Disk Support**: `applyPatchToFiles()` for dictionary of in-memory files, and `applyPatchToFile()` for direct disk edits.
* **Bun & Node Compatible**: Ships native TypeScript export for Bun and pre-bundled ESM for Node.

---

## Installation

```sh
# npm
npm install @dharmax/block-patcher

# bun
bun add @dharmax/block-patcher
```

---

## Usage

### 1. In-Memory Patching

```ts
import { applyPatch, parsePatch } from '@dharmax/block-patcher'

const patch = `
<<<< SEARCH
const port = 3000
====
const port = process.env.PORT || 8080
>>>>
`

const code = 'const port = 3000\napp.listen(port)'
const blocks = parsePatch(patch)
const { content, allApplied } = applyPatch(code, blocks)

console.log(content)
// "const port = process.env.PORT || 8080\napp.listen(port)"
```

---

### 2. Multi-File In-Memory Updates

```ts
import { applyPatchToFiles } from '@dharmax/block-patcher'

const files = {
    'src/index.ts': 'export const version = "0.1.0"',
    'src/utils.ts': 'export function log() {}',
}

const patch = `
File: src/index.ts
<<<< SEARCH
export const version = "0.1.0"
====
export const version = "0.2.0"
>>>>
`

const result = applyPatchToFiles(files, patch)
console.log(result.files['src/index.ts']) // 'export const version = "0.2.0"'
```

---

### 3. Direct Disk File Patching

```ts
import { applyPatchToFile } from '@dharmax/block-patcher'

const result = await applyPatchToFile('./src/server.ts', patchText)
if (result.allApplied) {
    console.log('File successfully updated on disk!')
}
```

---

## Testing

```sh
# Node
npm test

# Bun
bun test tests/index.test.mjs
```

---

## License

MIT © [dharmax](https://github.com/dharmax)
