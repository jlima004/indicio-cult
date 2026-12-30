// C1-T20 · executar após o build padrão, na raiz do repositório.
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const markers = [
  'c1-portfolio-7cb3-',
  'c1-aux-7cb3-',
  'anatomia-do-vazio',
  'biblioteca-noturna',
  'c2-probe-response',
  'app/pecas/route',
  'app/pecas/page',
  'app/pecas/midia.png',
  'app/pecas/mais.json',
  'IC-001.png',
  'referenceSha256',
  'Parte do catálogo não carregou',
  'Perfil Solar',
  'app/pecas/[slug]/route',
  'app/busca/route',
  'tests/fixtures/catalog',
  'tests\\fixtures\\catalog',
]
assert.ok(readFileSync('tests/fixtures/catalog/portfolio.json').includes(markers[0]))
assert.ok(readFileSync('tests/fixtures/catalog/scenarios.ts').includes(markers[1]))

function inspect(path) {
  let content = readFileSync(path)
  // O typecheck inclui as duas entradas de teste, mesmo sem rotas no app.
  if (path === '.next/cache/.tsbuildinfo') {
    const info = JSON.parse(content)
    info.fileNames = info.fileNames.filter(
      (name) =>
        ![
          '../../tests/fixtures/catalog/portfolio.json',
          '../../tests/fixtures/catalog/scenarios.ts',
        ].includes(name),
    )
    content = Buffer.from(JSON.stringify(info))
  }
  for (const marker of markers)
    assert.ok(!path.replaceAll('\\', '/').includes(marker) && !content.includes(marker), path)
  return content
}

const control = mkdtempSync(join(tmpdir(), 'catalog-control-'))
try {
  for (const marker of markers) {
    const file = join(control, 'probe.nft.json')
    writeFileSync(file, marker)
    assert.throws(() => inspect(file), assert.AssertionError)
  }
  const file = join(control, 'c2-probe-response.html')
  writeFileSync(file, '')
  assert.throws(() => inspect(file), assert.AssertionError)
} finally {
  rmSync(control, { recursive: true })
}

let traces = 0
let prerendered = 0
for (const root of [
  '.next/static',
  '.next/standalone',
  '.next/server',
  'public',
  '.next/cache',
  '.next',
]) {
  const entries = readdirSync(root, { recursive: root !== '.next', withFileTypes: true })
  let files = 0
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    const content = inspect(path)
    files++
    if (path.endsWith('.nft.json')) traces++
    if (/\.(html|rsc|body)$/.test(path)) prerendered++
    if (root === '.next/static') {
      for (const secret of ['ci-unused-foundation-e2e', 'SUPABASE_SERVICE_ROLE_KEY'])
        assert.ok(!content.includes(secret), path)
    }
  }
  if (root !== '.next/cache') assert.ok(files > 0, root)
  console.log(root, files)
}
assert.ok(traces > 0 && prerendered > 0)
console.log({ traces, prerendered })
