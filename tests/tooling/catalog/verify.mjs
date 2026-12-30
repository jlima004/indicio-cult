import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { check, paths } from './http.mjs'
import { site } from './process.mjs'

async function browser() {
  const b = await chromium.launch({ env: { PATH: process.env.PATH } })
  try {
    const context = await b.newContext({ serviceWorkers: 'block' })
    let blocked = 0,
      local = 0
    await context.route('**/*', (route) => {
      if (new URL(route.request().url()).origin !== site) {
        blocked++
        return route.abort()
      }
      local++
      return route.continue()
    })
    const control = await context.newPage()
    await assert.rejects(control.goto('http://127.0.0.1:3218/control'))
    assert.equal(blocked, 1)
    await control.close()
    const page = await context.newPage()
    for (const path of paths) assert.equal((await page.goto(site + path)).status(), 200)
    assert.equal(blocked, 1)
    assert.ok(local >= 3)
    console.log('Chromium', b.version(), { local, control: 1, external: blocked - 1 })
  } finally {
    await b.close()
  }
}

export async function exercise(source) {
  const a = await check('/pecas')
  assert.deepEqual(a.collections, ['C01', 'C02', 'C03'])
  assert.equal(a.total, 12)
  assert.equal(a.items.length, 8)
  assert.equal(a.hasNext, true)
  const b = await check('/pecas?page=2')
  assert.equal(b.items.length, 4)
  assert.equal(b.hasNext, false)
  assert.deepEqual(
    [...a.items, ...b.items].map((p) => p.id),
    Array.from({ length: 12 }, (_, i) => 'IC-' + String(i + 1).padStart(3, '0')),
  )
  const black = '/pecas?colors=Preta&sizes=M'
  const two = black + '&collections=C01&collections=C02'
  for (const [url, count] of [
    [black, 6],
    [two, 4],
    [two + '&themes=Identidade', 2],
    [two + '&themes=Identidade&max=15000', 0],
    ['/pecas?max=15000', 0],
  ])
    assert.equal((await check(url)).total, count)
  assert.deepEqual(await check(paths[1]), {
    id: 'IC-004',
    status: 'success',
    enabled: false,
    price: 17900,
  })
  assert.equal((await check('/pecas/inexistente', 404)).status, 'not-found')
  assert.equal((await check('/pecas/INVALID', 400)).status, 'invalid')
  const group = await check('/busca?q=Biblioteca%20Noturna')
  assert.deepEqual(group.collections, ['C03'])
  assert.deepEqual(group.pieces, ['IC-009', 'IC-010', 'IC-011', 'IC-012'])
  assert.deepEqual((await check('/busca?q=SILENCIO')).pieces, ['IC-002'])
  assert.equal((await check('/busca?suggest&q=b')).status, 'empty')
  const suggest = await check('/busca?suggest&q=bi')
  assert.equal(suggest.pieces.length, 3)
  assert.equal(suggest.collections.length, 1)
  for (const headers of [
    { host: 'localhost:3219', 'x-forwarded-host': '127.0.0.1:3219' },
    { origin: 'https://example.invalid' },
    { forwarded: 'host=localhost' },
    { 'x-forwarded-host': 'example.invalid' },
    { 'x-forwarded-for': '192.0.2.1' },
    { 'x-forwarded-proto': 'https' },
  ])
    await check('/pecas', 404, headers)
  for (const path of paths) {
    await check(path, 200, { origin: site }, 'HEAD')
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])
      await check(path, 405, {}, method)
  }
  await browser()
  const bytes = readFileSync(source)
  try {
    writeFileSync(source, '')
    assert.equal((await check('/pecas', 503)).status, 'unavailable')
    writeFileSync(source, '{')
    assert.equal((await check('/pecas', 503)).status, 'invalid-data')
    const data = JSON.parse(bytes)
    data.complete = false
    data.pieces.pop()
    writeFileSync(source, JSON.stringify(data))
    assert.equal((await check('/pecas')).status, 'incomplete')
    assert.equal((await check('/pecas/inexistente')).status, 'incomplete')
  } finally {
    writeFileSync(source, bytes)
  }
  assert.deepEqual(await check('/pecas'), a)
}
