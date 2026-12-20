import { expect, test } from '@playwright/test'

test('T11 isola visitantes no retorno de conta à vitrine', async ({ browser, baseURL }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()])
  try {
    await Promise.all(
      contexts.map(async (context, index) => {
        const marker = 'visitante-' + index
        await context.addCookies([{ name: 'test-context', value: marker, url: baseURL! }])
        const page = await context.newPage()
        const redirect = page.waitForResponse((response) => response.status() === 302)
        await page.goto(new URL('/conta?next=/admin&code=teste', baseURL).href)
        const headers = (await redirect).headers()
        expect(headers['cache-control']).toContain('no-store')
        expect(headers['referrer-policy']).toBe('no-referrer')
        expect(new URL(headers.location!, baseURL).href).toBe(new URL('/', baseURL).href)
        await expect(page).toHaveURL(new URL('/', baseURL).href)
        expect(await page.evaluate(() => document.cookie)).toBe('test-context=' + marker)
        expect(await page.content()).not.toContain('visitante-')
      }),
    )
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})
