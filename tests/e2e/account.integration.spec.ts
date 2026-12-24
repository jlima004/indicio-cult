import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

const app = 'http://127.0.0.1:3000'
const api = 'http://127.0.0.1:58321'
const capture = 'http://127.0.0.1:58324/api/v1/'
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
test.skip(process.env.IDENTITY_WEB_TEST !== '1', 'Supervisor local obrigatório')

async function rpc(token: string, name: string) {
  const r = await fetch(api + '/rest/v1/rpc/identity_' + name, {
    method: 'POST',
    headers: {
      apikey: anon!,
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
    },
    body: '{}',
    redirect: 'error',
  })
  expect(r.ok).toBe(true)
  return r.json()
}
async function mailbox(path: string) {
  const r = await fetch(capture + path, { redirect: 'error' })
  expect(r.ok).toBe(true)
  return r.json()
}
async function confirm(email: string, type = 'signup') {
  const messages = (await mailbox('messages')).messages.filter(
    (m: { To: { Address: string }[] }) => m.To[0]?.Address === email,
  )
  expect(messages.length).toBe(type === 'signup' ? 1 : 2)
  const message = await mailbox('message/' + encodeURIComponent(messages[0].ID))
  const url = new URL(message.HTML.match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'))
  expect(
    url.origin === api &&
      !url.username &&
      !url.password &&
      url.pathname === '/auth/v1/verify' &&
      url.searchParams.get('type') === type &&
      [app, app + '/'].includes(url.searchParams.get('redirect_to')!),
  ).toBe(true)
  async function click() {
    const result = await fetch(url, { redirect: 'manual' })
    expect([302, 303].includes(result.status)).toBe(true)
    const to = new URL(result.headers.get('location')!)
    expect(to.origin === app && to.pathname === '/' && !to.username && !to.password).toBe(true)
    return new URLSearchParams(to.hash.slice(1)).get('access_token')
  }
  const otp = await click()
  expect(!!otp).toBe(true)
  expect((await rpc(otp!, 'situation')) === null).toBe(true)
  expect((await click()) === null).toBe(true)
}
async function token(page: Page) {
  const cookies = (await page.context().cookies(app))
    .filter((c) => c.name.startsWith('sb-127-auth-token'))
    .sort((a, b) => a.name.localeCompare(b.name))
  const raw = cookies
    .map((c) => c.value)
    .join('')
    .replace(/^base64-/, '')
  return JSON.parse(Buffer.from(raw, 'base64url').toString()).access_token as string
}
async function navigate(page: Page, path: string) {
  const response = await page.goto(app + path)
  expect(response?.headers()['cache-control']).toContain('no-store')
  expect(response?.headers()['referrer-policy']).toBe('no-referrer')
  await page.waitForLoadState('networkidle')
}
async function submit(page: Page, email: string, password: string) {
  await page.fill('#email', email)
  await page.fill('#password', password)
  const response = page.waitForResponse((r) => r.url() === app + '/entrar/sessao')
  const start = performance.now()
  await page.locator('button[type=submit]').click()
  const r = await response
  expect(r.status()).toBe(200)
  expect(r.headers()['cache-control']).toContain('no-store')
  if ((await r.headerValues('set-cookie')).length) {
    await expect(page.locator('#displayName')).toBeVisible()
    return 'continue'
  }
  const body = await r.json()
  if (body.state !== 'continue') expect((await r.headerValues('set-cookie')).length).toBe(0)
  if (body.state === 'denied') {
    expect(JSON.stringify(body) === '{"state":"denied"}' && page.url() === app + '/entrar').toBe(
      true,
    )
    await expect(page.locator('#status')).toHaveText('Não foi possível entrar com esses dados.')
    expect(
      (await page.inputValue('#email')) === email && (await page.inputValue('#password')) === '',
    ).toBe(true)
    console.log('Recusa em ms', Math.round(performance.now() - start))
  }
  return body.state
}
test('T13 teclado, largura, foco e privacidade', async ({ page, baseURL }) => {
  expect(baseURL === app).toBe(true)
  let photos = 0
  page.on('request', (r) => {
    if (r.url().includes('conta.webp')) photos++
  })
  for (const width of [320, 390, 720]) {
    await page.setViewportSize({ width, height: 480 })
    await navigate(page, '/criar-conta')
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(photos).toBe(0)
  expect((await page.locator('main').ariaSnapshot()).includes('textbox "E-mail"')).toBe(true)
  await page.focus('#email')
  await page.keyboard.press('Tab')
  await expect(page.locator('#password')).toBeFocused()
  await expect(page.locator('#password')).toHaveAttribute('autocomplete', 'new-password')
  await page.fill('#email', randomUUID() + '@example.invalid')
  await page.fill('#password', '🔒'.repeat(7))
  await page.keyboard.press('Enter')
  await expect(page.locator('#password')).toBeFocused()
  await expect(page.locator('#status')).toHaveText('Use pelo menos 8 caracteres.')
  await page.getByRole('button', { name: 'Mostrar' }).click()
  await expect(page.locator('#password')).toHaveAttribute('type', 'text')
})
test('T02 T03 T06 T08 T11 confirmação, isolamento e saída', async ({ browser, baseURL }) => {
  test.setTimeout(90000)
  expect(baseURL === app && process.env.NEXT_PUBLIC_SUPABASE_URL === api && !!anon).toBe(true)
  const a = await browser.newContext(),
    b = await browser.newContext()
  const first = await a.newPage(),
    second = await b.newPage()
  const email = randomUUID() + '@example.invalid',
    other = randomUUID() + '@example.invalid'
  const password = ' á🚀' + randomUUID().slice(0, 4) + ' '
  try {
    const forged = await a.request.post(app + '/entrar/sessao', {
      headers: { origin: 'https://invalid.example', 'x-identity': '1' },
      data: { action: 'logout' },
      maxRedirects: 0,
    })
    expect(forged.status()).toBe(404)
    for (const address of [email, email, other]) {
      await navigate(first, '/criar-conta')
      expect(await submit(first, address, password)).toBe('requested')
      await expect(first.getByText('Ir para entrar')).toBeVisible()
    }
    expect((await a.cookies()).length).toBe(0)
    await navigate(first, '/entrar')
    expect(await submit(first, email, password)).toBe('denied')
    expect(await submit(first, randomUUID() + '@example.invalid', password)).toBe('denied')
    await confirm(email)
    await confirm(other)
    expect(await submit(first, email, password)).toBe('continue')
    await expect(first.locator('#displayName')).toBeVisible()
    await first.reload()
    await expect(first.locator('#accepted')).not.toBeChecked()
    const original = await token(first)
    const stale = await a.request.post(app + '/entrar/sessao', {
      headers: { origin: app, 'x-identity': '1' },
      data: { action: 'complete', displayName: randomUUID(), version: 'old', accepted: true },
      maxRedirects: 0,
    })
    expect((await stale.json()).state).toBe('changed')
    const recovery = await fetch(api + '/auth/v1/recover', {
      method: 'POST',
      headers: { apikey: anon!, 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
      redirect: 'error',
    })
    expect(recovery.ok).toBe(true)
    await confirm(email, 'recovery')
    expect((await rpc(original, 'profile')) === null).toBe(true)
    await navigate(second, '/entrar')
    expect(await submit(second, other, password)).toBe('continue')
    await expect(second.locator('#displayName')).toBeVisible()
    const independent = await token(second)
    await first.locator('#logout').click()
    await expect(first.locator('#email')).toBeVisible()
    expect((await a.cookies()).length).toBe(0)
    expect((await rpc(original, 'situation')) === null).toBe(true)
    expect((await rpc(independent, 'situation'))?.eligible === false).toBe(true)
    expect(await submit(first, email, password)).toBe('continue')
    await expect(first.locator('#displayName')).toBeVisible()
    const current = await token(first)
    const name = randomUUID()
    await first.fill('#displayName', name)
    await first.locator('button[type=submit]').first().click()
    await expect(first.locator('#accepted')).toBeFocused()
    await first.check('#accepted')
    await first.locator('button[type=submit]').first().click()
    await expect(first).toHaveURL(app + '/')
    expect((await rpc(current, 'profile')) === name).toBe(true)
    expect((await rpc(independent, 'profile')) === null).toBe(true)
    await first.reload()
    expect(!(await first.content()).includes(name)).toBe(true)
    const before = await rpc(current, 'session')
    const sessionCookies = (await a.cookies(app))
      .filter((c) => c.name.startsWith('sb-127-auth-token'))
      .sort((x, y) => x.name.localeCompare(y.name))
    const raw = sessionCookies
      .map((c) => c.value)
      .join('')
      .replace(/^base64-/, '')
    const { refresh_token } = JSON.parse(Buffer.from(raw, 'base64url').toString())
    const refresh = await fetch(api + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: anon!, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token }),
      redirect: 'error',
    })
    expect(refresh.ok).toBe(true)
    const renewed = (await refresh.json()).access_token
    const after = await rpc(renewed, 'session')
    expect(
      before.createdAtMs === after.createdAtMs &&
        before.sessionId === after.sessionId &&
        after.expiresAtMs > Date.now() &&
        after.expiresAtMs - after.createdAtMs <= 720 * 3600000,
    ).toBe(true)
    await navigate(second, '/criar-conta')
    expect(!(await second.content()).includes(name)).toBe(true)
    await second.locator('#logout').click()
    await expect(second.locator('#email')).toBeVisible()
    for (let i = 0; i < 5; i++) expect(await submit(second, email, randomUUID())).toBe('denied')
    expect(await submit(second, email, password)).toBe('denied')
    expect((await b.cookies()).length).toBe(0)
    expect((await rpc(renewed, 'profile')) === name).toBe(true)

    // P2 · A suspensão de novas tentativas não impede a saída da sessão ativa.
    expect(await submit(second, other, password)).toBe('continue')
    const parallel = await token(second)
    await navigate(first, '/entrar')
    await expect(first.getByRole('heading', { name: /Minha conta/ })).toBeVisible()
    await expect(first.getByText('Sua sessão está ativa.')).toBeVisible()
    await expect(first.getByRole('link', { name: /voltar à loja/i })).toHaveAttribute('href', '/')
    await expect(first.locator('main input')).toHaveCount(0)
    expect(!(await first.content()).includes(name)).toBe(true)
    await first.reload()
    await first.getByRole('button', { name: 'Sair desta sessão' }).click()
    await expect(first.locator('#email')).toBeVisible()
    await expect(first).toHaveURL(app + '/entrar')
    expect((await a.cookies()).some((c) => c.name.startsWith('sb-127-auth-token'))).toBe(false)
    expect((await rpc(renewed, 'session')) === null).toBe(true)
    expect((await rpc(renewed, 'situation')) === null).toBe(true)
    expect((await rpc(renewed, 'profile')) === null).toBe(true)
    expect((await rpc(parallel, 'situation'))?.eligible === false).toBe(true)

    // Mesmo navegador, outra conta. A conclusão anterior não deve ser herdada.
    expect(await submit(first, other, password)).toBe('continue')
    const switched = await token(first)
    expect((await rpc(switched, 'situation'))?.eligible === false).toBe(true)
    expect((await rpc(switched, 'profile')) === null).toBe(true)
    await expect(first.locator('#accepted')).not.toBeChecked()
    await first.locator('#logout').click()
    await expect(first.locator('#email')).toBeVisible()
    expect((await rpc(switched, 'situation')) === null).toBe(true)
    expect((await rpc(parallel, 'situation'))?.eligible === false).toBe(true)
  } finally {
    await a.close()
    await b.close()
  }
})

test('T02 revisão, colagem e conclusões simultâneas', async ({ page, baseURL }) => {
  expect(baseURL === app && process.env.NEXT_PUBLIC_SUPABASE_URL === api && !!anon).toBe(true)
  const email = randomUUID() + '@example.invalid'
  const password = randomUUID().slice(0, 8)
  const denied = await fetch(api + '/auth/v1/signup', {
    method: 'POST',
    headers: { apikey: anon!, 'content-type': 'application/json' },
    body: JSON.stringify({ email: randomUUID() + '@example.invalid', password: password.slice(1) }),
    redirect: 'error',
  })
  expect(denied.status).toBe(422)
  await navigate(page, '/criar-conta')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: app })
  await page.evaluate(() => navigator.clipboard.writeText('🔒'.repeat(7)))
  await page.focus('#password')
  await page.keyboard.press('Control+v')
  expect(Array.from(await page.inputValue('#password')).length).toBe(7)
  await page.evaluate(() => navigator.clipboard.writeText(''))
  expect(await submit(page, email, password)).toBe('requested')
  await confirm(email)
  await navigate(page, '/entrar')
  expect(await submit(page, email, password)).toBe('continue')
  await page.setViewportSize({ width: 390, height: 814 })
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const endpoint = app + '/entrar/sessao'
  await page.route(
    endpoint,
    async (route) => {
      const data = route.request().postDataJSON()
      await route.continue({ postData: JSON.stringify({ ...data, version: 'old' }) })
    },
    { times: 1 },
  )
  await page.fill('#displayName', randomUUID())
  await page.check('#accepted')
  await page.locator('button[type=submit]').first().click()
  await expect(page.locator('#revisao')).toBeVisible()
  await expect(page.locator('#accepted')).not.toBeChecked()
  expect((await page.inputValue('#displayName')) === '').toBe(true)
  const current = await token(page)
  const status = await rpc(current, 'situation')
  const complete = async (displayName: string) => {
    const response = await page.request.post(endpoint, {
      headers: { origin: app, 'x-identity': '1' },
      data: { action: 'complete', displayName, version: status.version, accepted: true },
      maxRedirects: 0,
    })
    expect((await response.json()).state).toBe('home')
  }
  const names = [randomUUID(), randomUUID()]
  await Promise.all(names.map(complete))
  const saved = await rpc(current, 'profile')
  expect(names.includes(saved)).toBe(true)
  await complete(randomUUID())
  expect((await rpc(current, 'profile')) === saved).toBe(true)
})
