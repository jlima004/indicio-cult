// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { getResendConfig } from '@/lib/env/email'

const valid = {
  EMAIL_PROVIDER: 'resend',
  EMAIL_FROM: 'no-reply@mail.indiciocult.com.br',
  RESEND_API_KEY: 're_canary',
}

it('T04 — import sem credencial e configuração privada por operação', async () => {
  for (const name of Object.keys(valid)) vi.stubEnv(name, undefined)
  vi.resetModules()
  const { getResendConfig: read } = await import('@/lib/env/email')
  expect(read()).toBeNull()
  for (const [name, value] of Object.entries(valid)) vi.stubEnv(name, value)
  expect(read()).toEqual(valid)
  vi.stubEnv('RESEND_API_KEY', 're_rotated')
  expect(read()?.RESEND_API_KEY).toBe('re_rotated')
})

it.each([
  ['EMAIL_PROVIDER', 'smtp'],
  ['EMAIL_FROM', 'other@example.invalid'],
  ['EMAIL_FROM', valid.EMAIL_FROM + '\r\nBcc: other@example.invalid'],
  ['RESEND_API_KEY', ''],
  ['RESEND_API_KEY', ' re_canary'],
  ['RESEND_API_KEY', 're_canary\ninvalid'],
])('T04 — rejeita configuração inválida de %s sem expor valor', (name, value) => {
  for (const [key, v] of Object.entries(valid)) vi.stubEnv(key, v)
  vi.stubEnv(name, value)
  expect(getResendConfig()).toBeNull()
})

it.each([
  'NEXT_PUBLIC_EMAIL_FROM',
  'NEXT_PUBLIC_EMAIL_PROVIDER',
  'NEXT_PUBLIC_RESEND_API_KEY',
  'NEXT_PUBLIC_RESEND_OTHER',
])('T09 — rejeita %s antes da seleção pública, inclusive vazia', async (name) => {
  vi.stubEnv(name, '')
  vi.resetModules()
  await expect(import('@/lib/env/public')).rejects.toThrow(name)
  vi.stubEnv(name, 'private-canary')
  expect(() => getResendConfig()).toThrow(name)
  expect(() => getResendConfig()).not.toThrow(/private-canary/)
})

it('T09 — configuração privada não entra no objeto público', async () => {
  for (const [key, value] of Object.entries(valid)) vi.stubEnv(key, value)
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://example.invalid')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon')
  vi.resetModules()
  const { publicEnv } = await import('@/lib/env/public')
  expect(JSON.stringify(publicEnv)).not.toMatch(/re_canary|mail\.indiciocult|resend/i)
})
