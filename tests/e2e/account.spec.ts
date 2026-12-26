import { expect, test } from '@playwright/test'
test('demonstração fechada por padrão', async ({ request }) => {
  for (const path of [
    '/auth/callback?code=invalid',
    '/entrar',
    '/criar-conta?_rsc=test',
    '/entrar/sessao',
  ]) {
    const response = await request.fetch(path, {
      method: path.endsWith('sessao') ? 'POST' : 'GET',
      headers: { cookie: 'sb-127-auth-token=previous' },
    })
    expect(response.status()).toBe(404)
    expect(response.headers()['referrer-policy']).toBe('no-referrer')
    expect(response.headers()['cache-control']).toContain('no-store')
  }
})
