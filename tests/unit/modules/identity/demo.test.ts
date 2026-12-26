// @vitest-environment node
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/(conta)/entrar/sessao/route'
import { sessionResponse } from '@/lib/supabase/response'
import { localDemo } from '@/modules/identity/server/demo'

const mocks = vi.hoisted(() => ({
  publicEnv: {
    NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000',
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:58321',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local',
  },
  attempt: vi.fn(),
  close: vi.fn(),
  completeProfile: vi.fn(),
  mySituation: vi.fn(),
  track: vi.fn(),
  createRouteClient: vi.fn(),
}))
vi.mock('@/lib/env/public', () => mocks)
vi.mock('@/lib/analytics/track', () => mocks)
vi.mock('@/lib/supabase/server', () => mocks)
vi.mock('@/modules/identity/server/profile', () => mocks)
vi.mock('@/modules/identity/server/attempts', () => ({ localAttempts: () => mocks }))
const site = mocks.publicEnv.NEXT_PUBLIC_SITE_URL
const headers = {
  origin: site,
  host: '127.0.0.1:3000',
  'x-identity': '1',
  'content-type': 'application/json',
}
function post(data: object, override = {}) {
  const body = JSON.stringify(data)
  return POST(
    new Request(site + '/entrar/sessao', {
      method: 'POST',
      headers: { ...headers, 'content-length': String(Buffer.byteLength(body)), ...override },
      body,
    }),
  )
}
beforeEach(() => {
  vi.resetAllMocks()
  for (const [k, v] of Object.entries(mocks.publicEnv)) vi.stubEnv(k, v)
  vi.stubEnv('IDENTITY_LOCAL', '1')
  vi.stubEnv('IDENTITY_DB_PASSWORD', randomBytes(32).toString('hex'))
  vi.stubEnv('IDENTITY_HMAC', randomBytes(32).toString('hex'))
  vi.stubEnv('IDENTITY_ANON_SHA256', createHash('sha256').update('local').digest('hex'))
  mocks.close.mockResolvedValue(undefined)
})
const credentials = { action: 'login', email: 'a@example.invalid', password: randomUUID() }
it.each([
  'IDENTITY_LOCAL',
  'IDENTITY_DB_PASSWORD',
  'IDENTITY_HMAC',
  'IDENTITY_ANON_SHA256',
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
])('falha fechada com %s ausente ou divergente', async (name) => {
  for (const value of [undefined, 'https://invalid.example']) {
    vi.stubEnv(name, value)
    expect(localDemo(new Headers(headers))).toBeNull()
    expect((await post(credentials)).status).toBe(404)
  }
  expect(mocks.attempt).not.toHaveBeenCalled()
})
it('nega origem, host, formato, excesso, retorno arbitrário e senha de sete pontos', async () => {
  for (const bad of [
    { host: 'localhost:3000' },
    { origin: 'null' },
    { 'x-identity': '' },
    { 'content-type': 'text/plain' },
    { 'content-length': '8193' },
  ]) {
    expect((await post(credentials, bad)).ok).toBe(false)
  }
  expect((await post({ ...credentials, next: '/admin' })).ok).toBe(false)
  expect(
    await (await post({ ...credentials, action: 'signup', password: '🔒'.repeat(7) })).json(),
  ).toEqual({ state: 'short' })
  expect(mocks.attempt).not.toHaveBeenCalled()
})
it('descarta sessão parcial sem repetir a senha nem revogar a anterior', async () => {
  const pending = sessionResponse()
  const setSession = vi.fn(async () => {
    pending.setAll([{ name: 'partial', value: 'test', options: {} }], { pragma: 'no-cache' })
    throw Error()
  })
  mocks.createRouteClient.mockResolvedValue({
    client: { auth: { setSession } },
    finish: pending.finish,
  })
  mocks.attempt.mockResolvedValue({ state: 'authenticated', session: {} })
  const r = await post(credentials)
  expect(r.headers.has('set-cookie')).toBe(false)
  expect(r.headers.get('pragma')).toBe('no-cache')
  expect(await r.json()).toEqual({ state: 'unavailable' })
  expect(mocks.attempt).toHaveBeenCalledExactlyOnceWith(credentials)
  expect(mocks.close).toHaveBeenCalledTimes(1)
  expect(setSession).toHaveBeenCalledExactlyOnceWith({})
})
it('somente created emite sign_up e revalida elegibilidade', async () => {
  const form = { action: 'complete', version: 'v1', displayName: 'A', accepted: true }
  mocks.mySituation.mockResolvedValue(null)
  for (const result of ['created', 'accepted', 'unchanged', null, 'present_again']) {
    mocks.completeProfile.mockResolvedValueOnce(result)
    expect(await (await post(form)).json()).toEqual({
      state: result === 'present_again' ? 'changed' : 'unavailable',
    })
  }
  expect(mocks.track).toHaveBeenCalledExactlyOnceWith('sign_up', {})
  expect(mocks.mySituation).toHaveBeenCalledTimes(3)
})

it('encerra somente a sessão atual e devolve a exclusão do cookie', async () => {
  const pending = sessionResponse()
  const signOut = vi.fn(async () => {
    pending.setAll([{ name: 'sb-127-auth-token', value: '', options: { maxAge: 0 } }], {})
    return { error: null }
  })
  mocks.createRouteClient.mockResolvedValue({
    client: { auth: { signOut } },
    finish: pending.finish,
  })
  const response = await post({ action: 'logout' })
  expect(signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  expect(await response.json()).toEqual({ state: 'signedOut' })
  expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  expect(mocks.attempt).not.toHaveBeenCalled()
  expect(mocks.completeProfile).not.toHaveBeenCalled()
})

it('mantém intenção privada sem substituição por outra aba', async () => {
  mocks.attempt.mockResolvedValue({ state: 'requested' })
  const signup = { ...credentials, action: 'signup' }
  const response = await post(signup)
  const cookie = response.headers.get('set-cookie')
  expect(cookie?.includes('HttpOnly')).toBe(true)
  expect(cookie?.includes('SameSite=lax')).toBe(true)
  expect(await response.json()).toEqual({ state: 'requested' })
  const previous = { cookie: cookie!.split(';')[0] }
  const next = await post({ ...signup, email: 'b@example.invalid' }, previous)
  expect(await next.json()).toEqual({ state: 'requested' })
  expect(next.headers.has('set-cookie')).toBe(false)
  expect(mocks.attempt).toHaveBeenCalledTimes(1)
  const reset = await post({ action: 'restart' }, previous)
  expect(reset.headers.get('set-cookie')).toContain('Max-Age=0')
})
