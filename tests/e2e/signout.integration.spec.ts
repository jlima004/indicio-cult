import { randomUUID } from 'node:crypto'
import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test'
import type { Session } from '@supabase/supabase-js'

const site = 'http://127.0.0.1:3000'
const endpoint = site + '/entrar/sessao'
const api = 'http://127.0.0.1:58321'
const mail = 'http://127.0.0.1:58324/api/v1/'
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const everywhere = 'Sair de todos os dispositivos'
const authCookie = 'sb-127-auth-token'
const headers = { origin: site, 'x-identity': '1' }
test.skip(process.env.IDENTITY_WEB_TEST !== '1', 'Somente laboratório local isolado')

async function post(path: string, body: object, token = key) {
  return fetch(api + path, {
    method: 'POST',
    headers: { apikey: key, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
  })
}
async function account() {
  const credentials = { email: randomUUID() + '@example.invalid', password: randomUUID() }
  expect((await post('/auth/v1/signup', credentials)).ok).toBe(true)
  const inbox = await (await fetch(mail + 'messages', { redirect: 'error' })).json()
  const message = inbox.messages.find(
    (m: { To: { Address: string }[] }) => m.To[0]?.Address === credentials.email,
  )
  const { HTML } = await (
    await fetch(mail + 'message/' + encodeURIComponent(message.ID), { redirect: 'error' })
  ).json()
  const link = new URL(HTML.match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'))
  expect(
    link.origin === api &&
      link.pathname === '/auth/v1/verify' &&
      link.searchParams.get('type') === 'signup',
  ).toBe(true)
  const verify = await fetch(link, { redirect: 'manual' })
  expect([302, 303].includes(verify.status)).toBe(true)
  return async (): Promise<Session> => {
    const r = await post('/auth/v1/token?grant_type=password', credentials)
    expect(r.ok).toBe(true)
    return r.json()
  }
}
async function install(context: BrowserContext, s: Session) {
  await context.clearCookies()
  const value = 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64url')
  await context.addCookies(
    [value.slice(0, 900), value.slice(900)].map((value, i) => ({
      url: site,
      name: authCookie + '.' + i,
      value,
    })),
  )
}
async function access(s: Session, allowed: boolean, create = false) {
  expect(s.expires_at! > Date.now() / 1000).toBe(true)
  for (const name of ['complete', 'profile', 'session', 'situation']) {
    const body =
      name === 'complete' ? { p_name: 'Teste', p_version: 'teste-c02-v1', p_accepted: true } : {}
    const r = await post('/rest/v1/rpc/identity_' + name, body, s.access_token)
    expect(r.ok).toBe(true)
    const data = await r.json()
    expect(data !== null).toBe(allowed)
    if (allowed && name === 'complete')
      expect(data === (create ? 'created' : 'unchanged')).toBe(true)
  }
}
async function after(s: Session, alive: boolean) {
  await access(s, alive)
  const r = await post('/auth/v1/token?grant_type=refresh_token', {
    refresh_token: s.refresh_token,
  })
  expect(r.status).toBe(alive ? 200 : 400)
  const renewed = await r.json()
  expect(!!renewed.access_token).toBe(alive)
  if (alive) await access(renewed, true)
}
async function open(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: everywhere, exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: everywhere + '?' })
  await expect(dialog.getByText('Cancelar')).toBeFocused()
  return dialog.getByRole('button', { name: everywhere })
}
let a: Awaited<ReturnType<typeof account>>
let b: typeof a
test.beforeAll(async () => {
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL === api && !!key).toBe(true)
  a = await account()
  b = await account()
  await access(await a(), true, true)
  await access(await b(), true, true)
})
for (const global of [false, true]) {
  test(global ? 'S02 S03 S05 S09 global' : 'S01 S03 local', async ({ browser }) => {
    const sessions = [await a(), await a(), await b()]
    const contexts = await Promise.all(sessions.map(() => browser.newContext()))
    try {
      const pages = await Promise.all(
        contexts.map(async (c, i) => {
          await install(c, sessions[i]!)
          await access(sessions[i]!, true)
          const page = await c.newPage()
          await page.goto(site + '/')
          const r = await page.goto(site + '/entrar')
          expect(r?.headers()['cache-control']).toContain('no-store')
          await expect(page.getByText('Sua sessão está ativa.')).toBeVisible()
          return page
        }),
      )
      const page = pages[0]!
      const tab = await page.context().newPage()
      await tab.goto(site + '/entrar', { waitUntil: 'networkidle' })
      await expect(tab.getByText('Sua sessão está ativa.')).toBeVisible()
      const button = global ? await open(page) : page.locator('#logout')
      let calls = 0
      page.on('request', (r) => {
        if (r.url() === endpoint) calls++
      })
      const response = page.waitForResponse((r) => r.url() === endpoint)
      await button.dblclick()
      expect((await response).headers()['cache-control']).toContain('no-store')
      await expect(page.locator('#retorno')).toHaveText(
        global ? 'Você saiu de todos os dispositivos.' : 'Você saiu desta sessão.',
      )
      await expect(tab.locator('#email')).toBeVisible()
      expect((await page.context().cookies()).some((c) => c.name.startsWith(authCookie))).toBe(
        false,
      )
      await page.reload()
      await expect(page.locator('#email')).toBeVisible()
      await page.goBack()
      await page.goForward()
      await expect(page.locator('#email')).toBeVisible()
      expect(calls).toBe(1)
      await pages[1]!.reload()
      await expect(pages[1]!.getByText('Sua sessão está ativa.')).toHaveCount(global ? 0 : 1)
      await Promise.all(sessions.map((s, i) => after(s, i === 2 || (i === 1 && !global))))
      await access(await a(), true)
    } finally {
      await Promise.all(contexts.map((c) => c.close()))
    }
  })
}
test('S04 S05 S10 teclado e confirmação obsoleta', async ({ page, context }) => {
  const original = await a()
  await install(context, original)
  await page.goto(site + '/entrar', { waitUntil: 'networkidle' })
  const trigger = page.getByRole('button', { name: everywhere, exact: true }).first()
  await page.locator('#title').focus()
  await page.keyboard.press('Enter')
  let submissions = 0
  page.on('request', (r) => {
    if (r.url() === endpoint && r.method() === 'POST') submissions++
  })
  const shots = process.env.IDENTITY_SCREENSHOTS
  for (const width of [320, 390, 720, 1440]) {
    await page.setViewportSize({ width, height: width < 720 ? 814 : 960 })
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Cancelar')).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (shots) await page.screenshot({ path: shots + '/confirm-' + width + '.png' })
    await page.keyboard.press('Tab')
    await expect(page.getByRole('dialog').getByText(everywhere, { exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByText('Cancelar')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await open(page)
    await page.keyboard.press('Enter')
    await expect(trigger).toBeFocused()
  }
  expect(submissions).toBe(8) // Apenas as duas preparações por largura.
  for (const method of ['GET', 'HEAD'])
    expect((await context.request.fetch(endpoint, { method })).ok()).toBe(false)
  for (const [data, extra] of [
    [{ action: 'logoutAll' }, {}],
    [{ action: 'logout', scope: 'global' }, {}],
    [{ action: 'logout' }, { origin: 'null' }],
    [{ action: 'logout' }, { purpose: 'prefetch' }],
  ] as const) {
    expect(
      (await context.request.post(endpoint, { headers: { ...headers, ...extra }, data })).ok(),
    ).toBe(false)
  }
  await access(original, true)
  const replacements = [await a(), await b()]
  for (const [index, width] of [320, 390, 720, 1440].entries()) {
    await page.setViewportSize({ width, height: width < 720 ? 814 : 960 })
    await install(context, original)
    await page.reload()
    const button = await open(page)
    const replacement = replacements[index % 2]!
    await install(context, replacement)
    await button.press('Enter')
    await expect(page.locator('#status')).toBeFocused()
    await expect(page.locator('#status')).toHaveText(
      'Não foi possível validar esta sessão. A saída não foi solicitada. Selecione Retomar para verificar novamente.',
    )
    if (shots) await page.screenshot({ path: shots + '/stale-' + width + '.png' })
    await resume(page, 'Minha conta')
    await access(replacement, true)
    await access(original, true)
  }
})
test('S08 offline e perda da resposta após aceitação', async ({ page, context }) => {
  const s = await a()
  await install(context, s)
  await access(s, true)
  await page.goto(site + '/entrar')
  const button = await open(page)
  await context.setOffline(true)
  await button.click()
  await expect(page.locator('#status')).toHaveText(
    'Não foi possível confirmar a saída de todos os dispositivos.',
  )
  await context.setOffline(false)
  await access(s, true)
  await page.reload()
  const confirm = await open(page)
  let accepted = 0
  await page.route(endpoint, async (route) => {
    const response = await route.fetch({ maxRetries: 0, maxRedirects: 0 })
    if ((await response.json()).state === 'allRevoked') accepted++
    await route.abort('failed')
  })
  await confirm.click()
  await expect(page.locator('#status')).toHaveText(
    'Não foi possível confirmar a saída de todos os dispositivos.',
  )
  await after(s, false)
  await access(await a(), true)
  expect(accepted).toBe(1)
})

async function resume(page: Page, title: string) {
  const documents: string[] = []
  let writes = 0
  function record(r: Request) {
    if (r.isNavigationRequest()) documents.push(r.url())
    if (r.method() === 'POST') writes++
  }
  page.on('request', record)
  await page.getByRole('link', { name: 'Retomar' }).click()
  await expect(page.locator('#title')).toHaveText(title + '.')
  await page.waitForLoadState('networkidle')
  page.off('request', record)
  expect(documents[0]).toBe(site + '/entrar')
  const completing = title === 'Concluir cadastro'
  expect(page.url()).toBe(site + (completing ? '/criar-conta' : '/entrar'))
  expect(documents.length).toBeLessThanOrEqual(completing ? 2 : 1)
  expect(writes).toBe(0)
}

test('Retomar reavalia incerteza, ausência e cadastro incompleto', async ({ page, context }) => {
  const active = await a()
  const incomplete = await (await account())()
  for (const state of ['Minha sessão', 'Entrar', 'Concluir cadastro']) {
    await install(context, active)
    await page.goto(site + '/entrar')
    const confirm = await open(page)
    await context.clearCookies()
    await confirm.click()
    await expect(page.locator('#status')).toBeFocused()
    if (state === 'Minha sessão')
      await context.addCookies([{ url: site, name: authCookie + '.1', value: 'invalid' }])
    if (state === 'Concluir cadastro') await install(context, incomplete)
    await resume(page, state)
    if (state === 'Entrar')
      await expect(page.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
        'href',
        '/criar-conta',
      )
    else await expect(page.locator('#logout')).toBeEnabled()
  }
  await access(active, true)
})
