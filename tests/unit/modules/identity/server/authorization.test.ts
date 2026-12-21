import { createServerClient } from '@supabase/ssr'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { withCustomerResource } from '@/modules/identity/server/authorization'

vi.mock('@supabase/ssr', () => ({ createServerClient: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [] }) }))
vi.mock('@/lib/env/public', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'http://localhost',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test',
  },
}))

const a = '10000000-0000-4000-8000-000000000001'
const b = '10000000-0000-4000-8000-000000000002'
const sessionA = '20000000-0000-4000-8000-000000000001'
const sessionB = '20000000-0000-4000-8000-000000000002'
const start = Date.UTC(2026, 0, 1)
const limit = start + 30 * 86400000
const claims = {
  sub: a,
  session_id: sessionA,
  role: 'authenticated',
  is_anonymous: false,
  exp: limit / 1000 + 3600,
}
const current = {
  subject: a,
  sessionId: sessionA,
  createdAtMs: start,
  active: true,
  purpose: 'customer',
  eligible: true,
} as const
const read = vi.fn(async () => current)
const execute = vi.fn(async (subject: string) => (subject === a ? 'A' : 'B'))
const resource = { owner: async () => a, execute }
const denied = { ok: false, message: 'Acesso indisponível.' }
const getClaims = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(limit - 1)
  vi.clearAllMocks()
  vi.mocked(createServerClient).mockImplementation(
    () => ({ auth: { getClaims } }) as unknown as ReturnType<typeof createServerClient>,
  )
  getClaims.mockResolvedValue({ data: { claims }, error: null })
})
afterEach(() => {
  vi.useRealTimers()
})

it.each([
  null,
  {},
  { ...claims, sub: ' ' },
  { ...claims, session_id: undefined },
  { ...claims, role: 'service_role' },
  { ...claims, is_anonymous: true },
  { ...claims, exp: 0 },
])('T01 recusa visitante ou claims inválidas %#', async (value) => {
  getClaims.mockResolvedValue({ data: { claims: value }, error: null })
  expect(await withCustomerResource(resource, read)).toEqual(denied)
  expect(read).not.toHaveBeenCalled()
  expect(execute).not.toHaveBeenCalled()
})
it('T01 recusa erro mesmo com claims e não expõe exceções', async () => {
  getClaims
    .mockResolvedValueOnce({ data: { claims }, error: new Error('privado') })
    .mockRejectedValueOnce(new Error('privado'))
  for (let i = 0; i < 2; i++) expect(await withCustomerResource(resource, read)).toEqual(denied)
  expect(execute).not.toHaveBeenCalled()
})
it('T01 autoriza só o próprio recurso diretamente e exige fonte real por padrão', async () => {
  expect(await withCustomerResource(resource)).toEqual(denied)
  for (const owner of [b, null])
    expect(await withCustomerResource({ ...resource, owner: async () => owner }, read)).toEqual(
      denied,
    )
  expect(execute).not.toHaveBeenCalled()
  expect(await withCustomerResource(resource, read)).toEqual({ ok: true, value: 'A' })
  expect(read).toHaveBeenCalledWith({ subject: a, sessionId: sessionA })
  expect(execute).toHaveBeenCalledExactlyOnceWith(a)
})
it.each([
  { subject: b },
  { sessionId: sessionB },
  { active: false },
  { eligible: false },
  { purpose: 'recovery' },
  { purpose: 'admin' },
  { createdAtMs: undefined },
  { createdAtMs: NaN },
  { createdAtMs: limit },
])('T09 recusa estado incompatível %#', async (patch) => {
  const owner = vi.fn(resource.owner)
  expect(
    await withCustomerResource(
      { owner, execute },
      async () => ({ ...current, ...patch }) as typeof current,
    ),
  ).toEqual(denied)
  expect(owner).not.toHaveBeenCalled()
  expect(execute).not.toHaveBeenCalled()
})
it('T09 fonte indisponível ou revogada após validação', async () => {
  expect(
    await withCustomerResource(resource, async () => {
      throw Error('privado')
    }),
  ).toEqual(denied)
  expect(await withCustomerResource(resource, async () => null)).toEqual(denied)
  expect(execute).not.toHaveBeenCalled()
})
it('T09 refresh intermediário não reinicia o prazo', async () => {
  vi.setSystemTime(start + 15 * 86400000)
  expect(await withCustomerResource(resource, read)).toEqual({ ok: true, value: 'A' })
  getClaims.mockResolvedValue({
    data: { claims: { ...claims, iat: Date.now() / 1000 } },
    error: null,
  })
  for (const delta of [-1, 0, 1]) {
    vi.setSystemTime(limit + delta)
    expect((await withCustomerResource(resource, read)).ok).toBe(delta < 0)
  }
  expect(execute).toHaveBeenCalledTimes(2)
})
it('T11 intercala sessões sem compartilhar principal ou decisão', async () => {
  const paused = Promise.withResolvers<typeof current>()
  const entered = Promise.withResolvers<void>()
  const first = withCustomerResource(resource, () => {
    entered.resolve()
    return paused.promise
  })
  await entered.promise
  getClaims.mockResolvedValue({
    data: { claims: { ...claims, sub: b, session_id: sessionB } },
    error: null,
  })
  expect(
    await withCustomerResource({ ...resource, owner: async () => b }, async () => ({
      ...current,
      subject: b,
      sessionId: sessionB,
    })),
  ).toEqual({ ok: true, value: 'B' })
  paused.resolve(current)
  expect(await first).toEqual({ ok: true, value: 'A' })
  expect(createServerClient).toHaveBeenCalledTimes(2)
})

it('T01 trata ausência de sessão sem ler o recurso', async () => {
  getClaims.mockResolvedValue({ data: null, error: null })
  const owner = vi.fn(resource.owner)
  expect(await withCustomerResource({ owner, execute }, read)).toEqual(denied)
  expect(owner).not.toHaveBeenCalled()
  expect(execute).not.toHaveBeenCalled()
})

it('T11 não entrega erros da operação nem os registra', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect(
      await withCustomerResource(
        {
          ...resource,
          execute: async () => {
            throw Error('privado')
          },
        },
        read,
      ),
    ).toEqual(denied)
    expect(log).not.toHaveBeenCalled()
  } finally {
    log.mockRestore()
  }
})

it('rejeita import fora do servidor', async () => {
  vi.resetModules()
  vi.doUnmock('server-only')
  await expect(import('@/modules/identity/server/authorization')).rejects.toThrow(
    /Client Component/,
  )
})
