// T12. Simulamos claims, estado da sessão, descoberta, caixa e associação.
// O controle de sessão, posse e revalidação é o de identity.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { withCustomerResource } from '@/modules/identity/server/authorization'

const subject = '10000000-0000-4000-8000-000000000001'
const sessionId = '20000000-0000-4000-8000-000000000001'
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: {
          claims: {
            sub: subject,
            session_id: sessionId,
            role: 'authenticated',
            is_anonymous: false,
            exp: 4102444800,
          },
        },
      }),
    },
  }),
}))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.UTC(2026, 11, 28))
})
afterEach(() => {
  vi.useRealTimers()
})

const email = 'caixa+teste@example.invalid'
const binding = { owner: subject, store: 'loja', order: 'alvo', current: true }
const evidence = {
  active: true,
  mailbox: 'verified',
  associations: [binding],
  page: [
    { id: 'outro', contact: email },
    { id: 'alvo', contact: email },
  ],
  nextPage: 2 as number | null,
  totalCount: 3,
}

async function evaluate(change: Partial<typeof evidence>) {
  const { active, mailbox, associations, page, nextPage, totalCount } = { ...evidence, ...change }
  // NUV-13 observa uma página. Nem total nem paginação certificam ausência.
  const discovery = {
    candidates: page.filter((row) => row.contact === email),
    nextPage,
    totalCount,
    coverage: 'unproven' as const,
  }
  const read = vi.fn(async (owner: string, store: string, order: string) => ({
    owner,
    store,
    order,
    detail: 'privado',
  }))
  const createdAtMs = Date.now() - 1000
  const result = await withCustomerResource(
    {
      owner: async () => {
        if (mailbox !== 'verified' || !discovery.candidates.some((row) => row.id === 'alvo'))
          return null
        const matches = associations.filter(
          (a) => a.current && a.store === 'loja' && a.order === 'alvo',
        )
        return matches.length === 1 ? matches[0]!.owner : null
      },
      execute: async (owner) => {
        const row = await read(owner, 'loja', 'alvo')
        return row.detail
      },
    },
    async () => ({ subject, sessionId, createdAtMs, active, purpose: 'customer', eligible: true }),
  )
  return { read, response: { coverage: discovery.coverage, result } }
}

it('T12 autoriza só o alvo, mesmo sem próxima página', async () => {
  const { read, response } = await evaluate({ nextPage: null })
  expect(read).toHaveBeenCalledExactlyOnceWith(subject, 'loja', 'alvo')
  expect(response).toEqual({ coverage: 'unproven', result: { ok: true, value: 'privado' } })
})

const absent = { page: evidence.page.slice(0, 1) }
const cases: [string, Partial<typeof evidence>][] = [
  ['sessão inativa', { active: false }],
  [
    'contato divergente',
    { page: [evidence.page[0]!, { id: 'alvo', contact: email.toUpperCase() }] },
  ],
  ['outro titular', { associations: [{ ...binding, owner: 'outro' }] }],
  ['outra loja', { associations: [{ ...binding, store: 'outra' }] }],
  ['outro recurso', { associations: [{ ...binding, order: 'outro' }] }],
  ['associação antiga', { associations: [{ ...binding, current: false }] }],
  ['associação ambígua', { associations: [binding, { ...binding, owner: 'outro' }] }],
  ['secundário pendente', { mailbox: 'pending' }],
  ['em troca', { mailbox: 'changing' }],
  ['caixa ambígua', { mailbox: 'ambiguous' }],
  ['só navegador', { mailbox: 'browser' }],
  ['coincidência sem associação', { associations: [] }],
  ['página vazia', { page: [] }],
  ['candidato ausente', absent],
  ['ausente sem próxima página', { ...absent, nextPage: null }],
  ['página vazia com total zero', { page: [], totalCount: 0 }],
]
it.each(cases)('T12 recusa sem divulgação ou leitura privada · %s', async (_, change) => {
  const { read, response } = await evaluate(change)
  expect(read).not.toHaveBeenCalled()
  expect(response).toEqual({
    coverage: 'unproven',
    result: { ok: false, message: 'Acesso indisponível.' },
  })
})
