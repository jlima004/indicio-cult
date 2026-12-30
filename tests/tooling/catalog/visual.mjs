import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { site } from './process.mjs'

export function mount(app) {
  const dir = join(app, 'src/app/pecas')
  for (const [from, to] of [
    ['page.tsx', 'page.tsx'],
    ['more.ts', 'mais.json/route.ts'],
    ['media.ts', 'midia.png/route.ts'],
  ]) {
    mkdirSync(join(dir, to, '..'), { recursive: true })
    cpSync('tests/tooling/catalog/' + from, join(dir, to))
  }
  // Desabilitar a rota de otimização somente no build privado.
  const config = join(app, 'next.config.ts')
  const source = readFileSync(config, 'utf8')
  assert.ok(source.includes("output: 'standalone'"))
  writeFileSync(
    config,
    source.replace(
      "output: 'standalone'",
      `output: 'standalone',
images:{unoptimized:true},
async headers(){return [{source:'/pecas',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow'},{key:'Cache-Control',value:'no-store'}]}]}`,
    ),
  )
}

export function staticFiles(app) {
  const target = join(app, '.next/standalone/.next/static')
  cpSync(join(app, '.next/static'), target, { recursive: true })
  cpSync(join(app, 'public/images/og/indicio-cult-logo.svg'), join(target, 'indicio-cult-logo.svg'))
}

export async function pageCheck() {
  const res = await fetch(site + '/pecas')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/html/)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.match(await res.text(), /Perfil Solar/)
}
