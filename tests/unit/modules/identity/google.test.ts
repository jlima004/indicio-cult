// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { takeIntent } from '@/modules/identity/server/return-intent'
import { accept, simulation, evaluate, type Evidence } from './google-model'

function sample(email = 'a.b+one@gmail.com'): Evidence {
  return {
    session: { subject: 'A', id: 'first', method: 'oauth', active: true, started: 0, expires: 3e9 },
    account: {
      id: 'A',
      email,
      pending: false,
      identities: [{ provider: 'google', owner: 'A', id: 'sub', email, verified: true }],
    },
    proof: {
      source: 'verified-id-token',
      issuer: 'https://accounts.google.com',
      subject: 'A',
      session: 'first',
      sub: 'sub',
      email,
      verified: true,
      issued: 1,
      expires: 1000,
    },
    profile: { owner: 'A', name: 'A', accepted: ['v1'] },
    resourceOwner: 'A',
    version: 'v1',
    now: 2,
  }
}
it.each<[string, (e: Evidence) => void]>([
  ['G01 editable', (e) => (e.proof.source = 'metadata')],
  [
    'G04 navegador',
    (e) => {
      e.proof.source = 'browser'
      e.proof.hd = 'team.invalid'
    },
  ],
  ['G05 pendente', (e) => (e.account.pending = true)],
  ['G05 divergente', (e) => (e.account.email = 'ab+one@gmail.com')],
  ['G05 sufixo', (e) => (e.account.email = 'a.b@gmail.com')],
  ['G05 sem endereço', (e) => (e.account.email = '')],
  ['G05 não verificado', (e) => (e.proof.verified = false)],
  ['G06 outro titular', (e) => (e.resourceOwner = 'B')],
  ['G07 colisão', (e) => (e.account.id = 'B')],
  ['G07 outro sub', (e) => (e.proof.sub = 'other')],
  ['G07 duplicada', (e) => e.account.identities.push(e.account.identities[0]!)],
  [
    'G07 terceiro',
    (e) => e.account.identities.push({ ...e.account.identities[0]!, provider: 'other' }),
  ],
  ['G08 perfil anterior', (e) => (e.profile.owner = 'B')],
  ['G09 AMR', (e) => (e.proof.source = 'amr')],
  ['G09 emissor', (e) => (e.proof.issuer = 'other')],
  ['G09 prova antiga', (e) => (e.now = 1000)],
  ['G09 recuperação', (e) => (e.session.method = 'recovery')],
  ['G12 revogada', (e) => (e.session.active = false)],
  ['G12 outra sessão', (e) => (e.session.id = 'second')],
  ['G12 expirou', (e) => (e.session.expires = e.now)],
  ['G12 troca', (e) => (e.session.subject = 'B')],
])('%s', (_, change) => {
  const e = sample()
  change(e)
  expect(evaluate(e)).toBe('neutral')
})

it('G11 consome antes de aguardar e recusa outra finalidade', () => {
  const pending = new Map([
    ['browser', { purpose: 'confirmation', started: 0, ttl: 300000, value: vi.fn() }],
  ])
  expect(takeIntent(pending, 'browser', 'provider', 1)).toBeUndefined()
  expect(pending.size).toBe(0)
})

it('G01 G10 nome, aceite explícito e repetição', () => {
  const e = sample()
  e.profile = { owner: 'A', name: '', accepted: [] }
  expect(evaluate(e)).toBe('incomplete')
  expect(accept(e, 'A', 'v1', false)).toBe('neutral')
  expect(accept(e, '', 'v1', true)).toBe('incomplete')
  expect(accept(e, 'A', 'old', true)).toBe('neutral')
  expect(e.profile.accepted).toEqual([])
  expect(accept(e, 'A', 'v1', true)).toBe('eligible')
  expect(accept(e, 'B', 'v1', true)).toBe('eligible')
  expect(e.profile).toEqual({ owner: 'A', name: 'A', accepted: ['v1'] })
})
it('G02 G03 G04 autoridade Workspace precisa vir do provedor', () => {
  const e = sample('a@team.invalid')
  expect(evaluate(e)).toBe('independent-proof')
  e.proof.hd = 'team.invalid'
  expect(evaluate(e)).toBe('eligible')
  e.proof.source = 'browser'
  expect(evaluate(e)).toBe('neutral')
  e.proof.source = 'verified-id-token'
  e.account.identities[0]!.owner = 'B'
  expect(evaluate(e)).toBe('neutral')
})
it('G06 G08 reavalia o conjunto efetivo e preserva o perfil do UUID', () => {
  const e = sample()
  const email = {
    provider: 'email' as const,
    owner: 'A',
    id: 'A',
    email: e.account.email,
    verified: true,
  }
  e.account.identities.push(email)
  expect(evaluate(e)).toBe('eligible')
  e.version = 'v2'
  expect(evaluate(e)).toBe('incomplete')
  expect(accept(e, 'B', 'v2', true)).toBe('eligible')
  expect(e.profile).toEqual({ owner: 'A', name: 'A', accepted: ['v1', 'v2'] })
  email.verified = false
  expect(evaluate(e)).toBe('neutral')
  e.account.identities.pop()
  e.proof.session = 'pending'
  expect(evaluate(e)).toBe('neutral')
  e.proof.session = e.session.id
  e.profile = { owner: 'A', name: '', accepted: [] }
  expect(evaluate(e)).toBe('incomplete')
})
it('G11 duas abas, navegador errado, conflito e retorno anterior', async () => {
  const flow = simulation()
  const exchange = vi.fn(async (code: string) => (code === 'current' ? sample() : null))
  expect(flow.begin('one', exchange)).toBe(true)
  expect(flow.begin('one', async () => null)).toBe(false)
  for (const browser of ['', 'two'])
    expect(await flow.finish(browser, 1, 'current')).toBe('neutral')
  expect(exchange).not.toHaveBeenCalled()
  const finish = () => flow.finish('one', 59999, 'current', 'A')
  expect(await Promise.all([finish(), finish()])).toEqual(['eligible', 'neutral'])
  expect(exchange).toHaveBeenCalledTimes(1)
  flow.begin('one', exchange)
  expect(await flow.finish('one', 2, 'old')).toBe('neutral')
  expect(await finish()).toBe('neutral')
  flow.begin('one', exchange)
  expect(await flow.finish('one', 60000, 'current')).toBe('neutral')
  expect(exchange).toHaveBeenCalledTimes(2)
})
it('G10 G11 falha, cancelamento e troca de titular não instalam sessão', async () => {
  for (const result of [
    async () => null,
    async () => {
      throw Error()
    },
    async () => sample(),
  ]) {
    const flow = simulation()
    const exchange = vi.fn(result)
    flow.begin('one', exchange)
    for (let i = 0; i < 2; i++) expect(await flow.finish('one', 2, 'current', 'B')).toBe('neutral')
    expect(exchange).toHaveBeenCalledTimes(1)
  }
})
it('G12 renovação não move o limite de 720 horas', () => {
  const e = sample()
  e.now = 720 * 3600000 - 1
  e.proof.expires = e.session.expires
  expect(evaluate(e)).toBe('eligible')
  e.session.expires += 3600000
  e.now++
  expect(evaluate(e)).toBe('neutral')
})

it.each(['G01', 'G02', 'G06'])('%s exige simultaneamente procedência, sessão e vínculo', (kind) => {
  const e = sample(kind === 'G02' ? 'a@team.invalid' : undefined)
  if (kind === 'G01') e.profile = { owner: 'A', name: '', accepted: [] }
  if (kind === 'G02') e.proof.hd = 'team.invalid'
  if (kind === 'G06')
    e.account.identities.unshift({
      provider: 'email',
      id: 'A',
      owner: 'A',
      email: e.account.email,
      verified: true,
    })
  const original = structuredClone(e.profile)
  expect(evaluate(e)).toBe(kind === 'G01' ? 'incomplete' : 'eligible')
  for (const patch of [{ source: 'metadata' as const }, { session: 'other' }, { sub: 'other' }]) {
    const invalid = { ...e, proof: { ...e.proof, ...patch } }
    expect(accept(invalid, 'B', 'v1', true)).toBe('neutral')
    expect(e.profile).toEqual(original)
  }
})
