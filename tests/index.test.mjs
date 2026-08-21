import assert from 'node:assert/strict'
import test from 'node:test'
import {
    applyPatch,
    applyPatchToFiles,
    parsePatch,
} from '../dist/index.mjs'

test('parsePatch extracts blocks correctly with multiple formats and file headers', () => {
    const text = `
Here is a patch with standard format:
File: src/logic.ts
<<<< SEARCH
old logic
====
new logic
>>>>

And another with Aider 7-bracket format:
File: src/server.ts
<<<<<<< SEARCH
const port = 3000;
======= REPLACE
const port = process.env.PORT || 8080;
>>>>>>> REPLACE

And one wrapped in markdown code fence:
\`\`\`patch
File: src/config.json
<<<< SEARCH
"debug": false
====
"debug": true
>>>>
\`\`\`
`
    const blocks = parsePatch(text)
    assert.equal(blocks.length, 3)

    assert.equal(blocks[0].file, 'src/logic.ts')
    assert.equal(blocks[0].search, 'old logic')
    assert.equal(blocks[0].replace, 'new logic')

    assert.equal(blocks[1].file, 'src/server.ts')
    assert.equal(blocks[1].search, 'const port = 3000;')
    assert.equal(blocks[1].replace, 'const port = process.env.PORT || 8080;')

    assert.equal(blocks[2].file, 'src/config.json')
    assert.equal(blocks[2].search, '"debug": false')
    assert.equal(blocks[2].replace, '"debug": true')
})

test('applyPatch handles exact match', () => {
    const content = 'const x = 1;\nconst y = 2;'
    const blocks = [{file: null, search: 'const x = 1;', replace: 'const x = 100;'}]
    const result = applyPatch(content, blocks)
    assert.equal(result.content, 'const x = 100;\nconst y = 2;')
    assert.equal(result.allApplied, true)
})

test('applyPatch handles fuzzy whitespace match and indentation differences', () => {
    const content = 'function foo()  {\n    return true\n}'
    const blocks = [{
        file: null,
        search: 'function foo() {\n  return true\n}',
        replace: 'function bar() {\n  return false\n}',
    }]
    const result = applyPatch(content, blocks)
    assert.equal(result.content, 'function bar() {\n  return false\n}')
    assert.equal(result.summary[0].method, 'whitespace_flexible')
    assert.equal(result.allApplied, true)
})

test('applyPatch handles line-trimmed matches', () => {
    const content = 'import fs from "node:fs"\n\nconst a = 1'
    const blocks = [{
        file: null,
        search: '\nconst a = 1\n',
        replace: 'const a = 2',
    }]
    const result = applyPatch(content, blocks)
    assert.equal(result.content, 'import fs from "node:fs"\n\nconst a = 2')
    assert.equal(result.summary[0].method, 'trimmed_line')
})

test('applyPatchToFiles applies multi-file diffs cleanly', () => {
    const files = {
        'src/a.ts': 'export const a = 1;',
        'src/b.ts': 'export const b = 2;',
    }

    const patch = `
File: src/a.ts
<<<< SEARCH
export const a = 1;
====
export const a = 10;
>>>>

File: src/b.ts
<<<< SEARCH
export const b = 2;
====
export const b = 20;
>>>>
`
    const res = applyPatchToFiles(files, patch)
    assert.equal(res.allApplied, true)
    assert.equal(res.files['src/a.ts'], 'export const a = 10;')
    assert.equal(res.files['src/b.ts'], 'export const b = 20;')
})

test('applyPatch reports failure for missing block', () => {
    const content = 'nothing matches'
    const blocks = [{file: null, search: 'missing', replace: 'data'}]
    const result = applyPatch(content, blocks)
    assert.equal(result.allApplied, false)
    assert.equal(result.summary[0].ok, false)
})
