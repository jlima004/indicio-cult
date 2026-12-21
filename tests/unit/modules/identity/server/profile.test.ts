import { beforeEach, expect, it, vi } from 'vitest'
import { createClient } from '@/lib/supabase/server'
import { completeProfile, myProfile, mySituation } from '@/modules/identity/server/profile'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

const claims = {
  sub: '10000000-0000-4000-8000-000000000001',
  session_id: '20000000-0000-4000-8000-000000000001',
  exp: Math.floor(Date.now() / 1000) + 300,
  role: 'authenticated',
  is_anonymous: false,
}
const input = { displayName: 'Á', version: 'teste', accepted: true }
const getClaims = vi.fn()
const rpc = vi.fn()
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(createClient).mockResolvedValue({ auth: { getClaims }, rpc } as unknown as Awaited<
    ReturnType<typeof createClient>
  >)
  getClaims.mockResolvedValue({ data: { claims }, error: null })
})
it.each([
  { ...input, accepted: false },
  { ...input, accepted: undefined },
  { ...input, user_id: claims.sub },
  { ...input, displayName: '\n' },
  { ...input, displayName: 'a'.repeat(101) },
])('T02 recusa entrada inválida %#', async (value) => {
  expect(await completeProfile(value)).toBeNull()
  expect(rpc).not.toHaveBeenCalled()
})
it('T10 visitante e expiração impedem a chamada', async () => {
  getClaims
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { claims: { ...claims, exp: 1 } } })
  expect(await myProfile()).toBeNull()
  expect(await mySituation()).toBeNull()
  expect(rpc).not.toHaveBeenCalled()
})
it('T11 recusa erro e projeção inesperada', async () => {
  rpc
    .mockRejectedValueOnce(Error('privado'))
    .mockResolvedValueOnce({ data: 'nome', error: {} })
    .mockResolvedValueOnce({ data: { name: 'nome' } })
  for (let i = 0; i < 3; i++) expect(await myProfile()).toBeNull()
})
it('T02 usa somente os argumentos aprovados e permite reaceite sem nome', async () => {
  const situation = { version: 'teste', body: 'Teste', eligible: false }
  rpc
    .mockResolvedValueOnce({ data: situation })
    .mockResolvedValueOnce({ data: 'present_again' })
    .mockResolvedValueOnce({ data: 'accepted' })
    .mockResolvedValueOnce({ data: 'Á' })
  expect(await mySituation()).toEqual(situation)
  expect(await completeProfile(input)).toBe('present_again')
  expect(await completeProfile({ version: 'teste', accepted: true })).toBe('accepted')
  expect(rpc).toHaveBeenLastCalledWith('identity_complete', {
    p_version: 'teste',
    p_accepted: true,
  })
  expect(await myProfile()).toBe('Á')
  expect(createClient).toHaveBeenCalledTimes(4)
})
