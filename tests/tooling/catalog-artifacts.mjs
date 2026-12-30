// C1-T20 · executar após o build padrão, na raiz do repositório.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const markers = [
  'c1-portfolio-7cb3-',
  'c1-aux-7cb3-',
  'tests/fixtures/catalog',
  'tests\\fixtures\\catalog',
]
assert.ok(readFileSync('tests/fixtures/catalog/portfolio.json').includes(markers[0]))
assert.ok(readFileSync('tests/fixtures/catalog/scenarios.ts').includes(markers[1]))

let traces = 0
let prerendered = 0
for (const root of ['.next/static', '.next/standalone', '.next/server', 'public', '.next']) {
  const entries = readdirSync(root, { recursive: root !== '.next', withFileTypes: true })
  let files = 0
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    const content = readFileSync(path)
    files++
    if (path.endsWith('.nft.json')) traces++
    if (/\.(html|rsc|body)$/.test(path)) prerendered++
    for (const marker of markers) {
      assert.ok(!path.includes(marker) && !content.includes(marker), path)
    }
    if (root === '.next/static') {
      for (const secret of ['ci-unused-foundation-e2e', 'SUPABASE_SERVICE_ROLE_KEY'])
        assert.ok(!content.includes(secret), path)
    }
  }
  assert.ok(files > 0, root)
  console.log(root, files)
}
assert.ok(traces > 0 && prerendered > 0)
console.log({ traces, prerendered })
