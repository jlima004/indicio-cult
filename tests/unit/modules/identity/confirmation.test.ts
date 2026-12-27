// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { afterEach, expect, it, vi } from 'vitest'
import { GET, HEAD } from '@/app/auth/callback/route'
import { beginSignup } from '@/modules/identity/server/confirmation'
import type { Signup } from '@/modules/identity/server/attempts'

vi.mock('@/lib/env/public', () => ({ publicEnv: {} }))
vi.mock('@/modules/identity/server/demo', () => ({
  callbackAllowed: (r: Request) => r.headers.get('host') === '127.0.0.1:3000',
}))
const base = 'http://127.0.0.1:3000'
const query = '?code=' + randomUUID()
function start() {
  const response = NextResponse.json({})
  const save = beginSignup(new Request(base), response)
  const exchangeCodeForSession = vi.fn().mockRejectedValue(new Error('offline'))
  const signOut = vi.fn().mockResolvedValue({ error: null })
  const email = 'test@example.invalid',
    subject = randomUUID()
  save!({
    email,
    subject,
    auth: { exchangeCodeForSession, admin: { signOut } } as unknown as Signup['auth'],
  })
  const cookie = response.headers.get('set-cookie')!.split(';')[0]!
  const visit = async (search = query, value = cookie) => {
    const r = await GET(
      new Request(base + '/auth/callback' + search, {
        headers: { cookie: value, host: '127.0.0.1:3000' },
      }),
    )
    expect(r.status).toBe(303)
    expect(r.headers.get('location')).toBe(base + '/entrar#')
    expect(r.headers.get('referrer-policy')).toBe('no-referrer')
    expect(r.headers.get('cache-control')).toContain('no-store')
    expect(r.headers.get('set-cookie')?.includes('sb-') ?? false).toBe(false)
    expect(await r.text()).toBe('')
  }
  return { cookie, visit, exchangeCodeForSession, signOut, email, subject }
}
afterEach(() => {
  vi.restoreAllMocks()
})
it('recusa HEAD e configuração ausente no handler', async () => {
  expect(HEAD().status).toBe(404)
  expect((await GET(new Request(base + '/auth/callback' + query))).status).toBe(404)
})
it.each([
  '',
  '?code=',
  '?code=bad',
  '?error=expired',
  query + '&error=x',
  query + '&code=x',
  query + '&type=recovery',
  query + '&next=/admin',
  query + '&returnTo=/',
])('invalida o retorno inválido %# sem troca', async (search) => {
  const { visit, exchangeCodeForSession } = start()
  await visit(search)
  await visit()
  expect(exchangeCodeForSession).not.toHaveBeenCalled()
})
it.each([-1, 299999, 300000, 300001])('confere prazo exclusivo em %i ms', async (age) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  const { visit, exchangeCodeForSession } = start()
  clock.mockReturnValue(now + age)
  await visit()
  expect(exchangeCodeForSession).toHaveBeenCalledTimes(age === 299999 ? 1 : 0)
})
it('impede troca sem intenção e consome antes de aguardar uma troca inconclusiva', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { visit, exchangeCodeForSession } = start()
  await visit(query, '')
  await visit(query, 'ic-signup=invalid')
  expect(exchangeCodeForSession).not.toHaveBeenCalled()
  await Promise.all([visit(), visit()])
  await visit()
  expect(exchangeCodeForSession).toHaveBeenCalledTimes(1)
  expect(warn).toHaveBeenCalledExactlyOnceWith('identity', 'confirmation_indeterminate')
})
it('invalida antes da falha de escrita sem tentar a troca', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { visit, exchangeCodeForSession } = start()
  const proto = Object.getPrototypeOf(NextResponse.json({}).cookies)
  vi.spyOn(proto, 'set').mockImplementationOnce(() => {
    throw Error()
  })
  await visit()
  await visit()
  expect(exchangeCodeForSession).not.toHaveBeenCalled()
})
it.each(['other', 'recovery', 'cleanup', 'ok'])(
  'revoga só a sessão técnica em %s',
  async (mode) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { visit, exchangeCodeForSession, signOut, email, subject } = start()
    const jwt =
      'x.' +
      Buffer.from(
        JSON.stringify({
          sub: subject,
          email,
          amr: [{ method: mode === 'recovery' ? 'recovery' : 'email/signup' }],
        }),
      ).toString('base64url') +
      '.x'
    const user = { id: mode === 'other' ? randomUUID() : subject, email, email_confirmed_at: 'now' }
    exchangeCodeForSession.mockResolvedValue({ data: { session: { user, access_token: jwt } } })
    if (mode === 'cleanup') signOut.mockResolvedValue({ error: {} })
    await visit()
    expect(signOut).toHaveBeenCalledExactlyOnceWith(jwt, 'local')
    expect(warn).toHaveBeenCalledTimes(mode === 'ok' ? 0 : 1)
  },
)

it('não escolhe nem substitui uma intenção entre cookies ambíguos', async () => {
  const { cookie, visit, exchangeCodeForSession } = start()
  const duplicate = cookie + '; ' + cookie
  expect(
    beginSignup(new Request(base, { headers: { cookie: duplicate } }), NextResponse.json({})),
  ).toBeNull()
  await visit(query, duplicate)
  expect(exchangeCodeForSession).not.toHaveBeenCalled()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await visit()
  expect(exchangeCodeForSession).toHaveBeenCalledTimes(1)
})
