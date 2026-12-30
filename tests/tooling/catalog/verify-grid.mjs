import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { chromium } from 'playwright'
import { expect } from '@playwright/test'
import { site } from './process.mjs'
import { check, closed } from './http.mjs'
import { pageCheck } from './visual.mjs'

function privateResponse(res) {
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.ok(!res.headers.has('set-cookie'))
}

async function http(assets) {
  await pageCheck()
  for (const headers of [{}, { rsc: '1' }, { rsc: '1', 'next-router-prefetch': '1' }]) {
    const res = await fetch(site + '/pecas', { headers })
    privateResponse(res)
    const text = await res.text()
    assert.doesNotMatch(
      text,
      /c1-portfolio|variants|primary":|IC-0\d\d|sha256|portfolio\.json|c2-probe|ci-unused|schema.org\/Offer/i,
    )
    if (!headers['next-router-prefetch']) assert.match(text, /Perfil Solar/)
  }
  for (const path of [
    '/busca',
    '/pecas/perfil-solar',
    '/pecas/midia.png?peca=../',
    '/pecas/midia.png?peca=desconhecida',
    '/_next/image?url=%2Fpecas%2Fmidia.png%3Fpeca%3Dperfil-solar&w=640&q=75',
  ]) {
    const res = await fetch(site + path)
    assert.equal(res.status, 404, path)
    assert.doesNotMatch(res.headers.get('content-type') ?? '', /image|json/)
  }
  await check('/pecas/midia.png?peca=perfil-solar', 404, { host: 'localhost:3219' })
  for (const a of assets) {
    const res = await fetch(site + '/pecas/midia.png?peca=' + a.slug)
    privateResponse(res)
    assert.equal(res.headers.get('content-type'), 'image/png')
    const buffer = Buffer.from(await res.arrayBuffer())
    assert.equal(buffer.length, a.bytes)
    assert.equal(createHash('sha256').update(buffer).digest('hex'), a.sha256)
  }
  console.log('PNG', assets.length)
}

export async function verifyGrid(source, { index, count, revoke }, kit) {
  const assets = JSON.parse(readFileSync(index))
  const output = mkdtempSync('/tmp/d1-evidence-')
  console.log('Screens', output)
  await http(assets)
  await browserGrid(source, index, output)
  revoke()
  await closed()
  assert.equal(count, kit ? 12 : 0, 'Inventário de mídia incompleto')
}

export async function browserGrid(source, index, output) {
  const original = readFileSync(source)
  const data = JSON.parse(original)
  const inventory = readFileSync(index)
  const assets = JSON.parse(inventory)
  const count = assets.length
  const browser = await chromium.launch({ env: { PATH: process.env.PATH } })
  try {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    let blocked = 0,
      local = 0,
      more = 0
    await context.route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (url.origin !== site) {
        blocked++
        return r.abort()
      }
      local++
      if (url.pathname === '/pecas/mais.json') more++
      return r.continue()
    })
    const control = await context.newPage()
    await assert.rejects(control.goto('http://127.0.0.1:3218/control'))
    assert.equal(blocked, 1)
    await control.close()
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', () => errors.push('pageerror'))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push('console')
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status())
    })
    const visit = async (q = '') => {
      const res = await page.goto(site + '/pecas' + q)
      privateResponse({ headers: new Headers(await res.allHeaders()) })
    }
    const articles = page.locator('article')
    const names = page.locator('article h2')
    const button = (name) => page.getByRole('button', { name })
    const set = (data) => writeFileSync(source, JSON.stringify(data))
    const size = (width) => page.setViewportSize({ width, height: 900 })
    async function ready() {
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          [...document.images].map((img) => {
            img.loading = 'eager'
            return img.decode()
          }),
        )
      })
    }
    async function shot(label, width) {
      await expect(
        page.getByText('Demonstração · Dados fictícios, sem opção de compra.', { exact: true }),
      ).toBeVisible()
      await ready()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      await page.screenshot({ path: output + '/' + width + '-' + label + '.png', fullPage: true })
    }
    const expected = data.pieces.map((p) => p.name)
    for (const width of [320, 390, 720, 1440, 719, 1023, 1024]) {
      await size(width)
      await visit()
      await expect(names).toHaveText(expected.slice(0, 8))
      // O texto pode chegar no conteúdo oculto de Suspense antes do layout.
      await expect(articles.first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      const dims = await articles.evaluateAll((cards) => {
        const { x, y, width, height } = cards[0].firstElementChild.getBoundingClientRect()
        return {
          x,
          y,
          width,
          height,
          columns: cards.filter((c) => c.offsetTop === cards[0].offsetTop).length,
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      })
      console.log(width, dims)
      assert.equal(dims.columns, width < 720 ? 2 : width < 1024 ? 3 : 4)
      assert.ok(!dims.overflow)
      if (width === 390 || width === 1440)
        assert.deepEqual(
          [dims.x, dims.width, dims.height],
          width === 390 ? [24, 163, 196] : [64, 316, 356],
        )
      // R1-T08: medir as posições reais, inclusive na troca de três para quatro colunas.
      const prices = await articles.evaluateAll((cards) =>
        cards.map((card) => {
          const info = card.lastElementChild
          const price = info.lastElementChild.getBoundingClientRect()
          const description = info.firstElementChild.getBoundingClientRect()
          return {
            below: price.top >= description.bottom,
            beside: price.left >= description.right && price.top < description.bottom,
            fits: price.right <= card.getBoundingClientRect().right + 1,
          }
        }),
      )
      const layout = width === 1440 || width === 1023 ? 'beside' : 'below'
      assert.ok(
        prices.every((price) => price[layout] && price.fits),
        'preços em ' + width,
      )
      if ([719, 1023, 1024].includes(width)) continue
      await expect(page.getByText('8 de 12 peças')).toBeVisible()
      await expect(articles.locator('img')).toHaveCount(
        assets.slice(0, 8).filter((a) => expected.slice(0, 8).includes(a.name)).length,
      )
      await shot('inicial', width)
      const fonts = await page.evaluate(() =>
        Array.from(document.fonts)
          .filter((f) => f.status === 'loaded')
          .map((f) => f.family),
      )
      console.log('fonts', fonts)
      assert.match(fonts.join(''), /inter/i)
      assert.match(fonts.join(''), /cormorant/i)
      const expand = button(/Mostrar mais 4/)
      await expand.focus()
      const y = await page.evaluate(() => scrollY)
      const before = more
      await expand.evaluate((b) => {
        b.click()
        b.click()
      })
      await expect(names).toHaveText(expected)
      await expect(articles.nth(8)).toBeFocused()
      assert.equal(more - before, 1)
      assert.equal(await page.evaluate(() => scrollY), y)
      await expect(page.getByText('Mais 4 peças carregadas.')).toBeAttached()
      await expect(page.getByText('12 de 12 peças')).toBeVisible()
      assert.equal(page.url(), site + '/pecas?page=2')
      await shot('expandida', width)
      if (count === 12)
        assert.deepEqual(
          await articles.locator('img').evaluateAll((imgs) => imgs.map((i) => i.src)),
          data.pieces.map((p) => site + '/pecas/midia.png?peca=' + p.slug),
        )
      await button(/Voltar ao topo/).press('Enter')
      assert.equal(await page.evaluate(() => scrollY), 0)
      if (width < 720) {
        await page.locator('summary').tap()
        await page.keyboard.press('Tab')
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Escape')
        await expect(page.locator('summary')).toBeFocused()
        await page.locator('summary').press('Space')
      }
      await button('Biblioteca Noturna').tap()
      await expect(names).toHaveText(expected.slice(8))
      assert.equal(page.url(), site + '/pecas?collections=C03')
      await expect(articles.first()).toBeVisible()
      await expect(page.getByText('4 de 4 peças')).toBeVisible()
      await shot('colecao', width)
      set({ ...data, pieces: data.pieces.slice(0, 8) })
      await visit('?collections=C03')
      await expect(page.getByText('Nenhuma peça.')).toBeVisible()
      await shot('vazio', width)
      await button('Ver todas as peças').click()
      await expect(names).toHaveText(expected.slice(0, 8))
      await ready()
      writeFileSync(source, '{')
      await visit('?collections=C01')
      await expect(page.getByText('Algo saiu do lugar.')).toBeVisible()
      await shot('erro', width)
      set(data)
      await button(/Tentar de novo/).click()
      await expect(names).toHaveText(expected.slice(0, 4))
      await ready()
      for (const pieces of [data.pieces.slice(0, 2), []]) {
        set({ ...data, complete: false, pieces })
        await visit()
        await expect(page.getByText(/Parte do catálogo/)).toBeVisible()
        await expect(articles).toHaveCount(pieces.length)
        await expect(page.locator('progress,h1 small')).toHaveCount(0)
        assert.doesNotMatch(
          await page.locator('main').ariaSnapshot(),
          /Nenhuma|de \d+ peças|Mostrar mais|Voltar ao topo/,
        )
        if (pieces.length) await shot('parcial', width)
      }
      set(data)
      writeFileSync(index, '')
      await page.goto(site + '/pecas', { waitUntil: 'commit' })
      await expect(page.getByText('Atualizando peças…')).toBeVisible()
      await expect(page.locator('h1 small')).toHaveCount(0)
      await shot('carregando', width)
      writeFileSync(index, inventory)
      await expect(names).toHaveText(expected.slice(0, 8))
      await ready()
    }
    await size(390)
    writeFileSync(index, '[]')
    await visit()
    await expect(articles.getByText('Imagem indisponível')).toHaveCount(8)
    await expect(names).toHaveText(expected.slice(0, 8))
    await shot('sem-midia', 390)
    writeFileSync(index, inventory)
    // R1-T01–T07: a primeira página é completa. Só a expansão sofre a falha.
    await size(1440)
    for (const n of [0, 2, 12, 'error']) {
      await visit()
      await expect(names).toHaveText(expected.slice(0, 8))
      await ready()
      const before = more
      if (n === 'error') writeFileSync(source, '')
      else set({ ...data, complete: false, pieces: data.pieces.slice(0, n) })
      await button(/Mostrar mais/).press('Space')
      const alert = page.locator('main').getByRole('alert')
      await expect(alert).toContainText(
        n === 'error' ? 'Algo saiu do lugar.' : 'Parte do catálogo não carregou.',
      )
      await expect(names).toHaveText(expected.slice(0, 8))
      await expect(page.locator('progress,h1 small')).toHaveCount(0)
      assert.doesNotMatch(
        await page.locator('main').ariaSnapshot(),
        /Nenhuma peça|de \d+ peças|Voltar ao topo/,
      )
      assert.equal(page.url(), site + '/pecas')
      assert.equal(more - before, 1)
      const retry = button(/Tentar de novo/)
      await expect(retry).toBeFocused()
      if (n === 2 || n === 'error') await shot('expansao-' + n, 1440)
      set(data)
      // A nova tentativa deve funcionar a partir do foco corrente, sem refocar pelo locator.
      await page.keyboard.press('Enter')
      await expect(names).toHaveText(expected)
      await expect(articles.nth(8)).toBeFocused()
      await expect(alert).toHaveCount(0)
      await expect(page.getByText('12 de 12 peças')).toBeVisible()
      assert.equal(more - before, 2)
      assert.equal(page.url(), site + '/pecas?page=2')
      await ready()
    }
    const first = site + '/pecas'
    const second = first + '?page=2'
    await page.reload()
    await expect(names).toHaveText(expected)
    assert.equal(page.url(), second)
    await ready()
    // O popstate muda a URL antes de o reload de Catalog entregar o documento.
    async function traverse(direction, url) {
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.request().isNavigationRequest() && r.url() === url),
        page[direction](),
      ])
      assert.equal(response.status(), 200)
      assert.equal(page.url(), url)
    }
    await traverse('goBack', first)
    await expect(names).toHaveText(expected.slice(0, 8))
    await ready()
    await traverse('goForward', second)
    await expect(names).toHaveText(expected)
    await ready()
    for (const c of data.collections) {
      await button(c.name).click()
      const group = data.pieces.filter((p) => p.collectionId === c.id).map((p) => p.name)
      await expect(names).toHaveText(group)
      await page.reload()
      await expect(names).toHaveText(group)
      await button('Todas').click()
      await expect(names).toHaveText(expected.slice(0, 8))
    }
    for (const q of [
      '?page=999999999999999',
      '?page=2&page=2',
      '?collections=C01&page=2',
      '?collections=C01&collections=C02',
      '?limit=4',
      '?collections=C99',
    ]) {
      await visit(q)
      await expect(page.getByText('Seleção inválida.')).toBeVisible()
      await expect(articles).toHaveCount(0)
    }
    const changed = structuredClone(data)
    changed.collections[0].hidden = true
    changed.collections[1].parentId = 'C01'
    changed.pieces[8].name =
      'Nome extenso de uma peça para conferir a quebra em duas colunas na menor largura'
    changed.pieces[8].colors[0].variants[0].promotion = 12500
    set(changed)
    await size(320)
    await visit()
    await expect(articles).toHaveCount(4)
    await expect(page.getByText(/A partir de/)).toBeVisible()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    const denied = await fetch(site + '/pecas/midia.png?peca=perfil-solar')
    assert.equal(denied.status, 404)
    assert.equal((await denied.arrayBuffer()).byteLength, 0)
    assert.deepEqual(errors, [])
    assert.equal(blocked, 1)
    console.log('Chromium', browser.version(), {
      local,
      control: 1,
      external: blocked - 1,
      errors,
      more,
    })
  } finally {
    writeFileSync(index, inventory)
    writeFileSync(source, original)
    await browser.close()
  }
}
