// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { attemptKey, classify, localAttempts } from '@/modules/identity/server/attempts'

const query = vi.hoisted(() => vi.fn())
vi.mock('pg', () => ({
  Pool: class {
    query = query
    on() {}
    async end() {}
  },
}))
vi.mock('node:timers/promises', () => ({ setTimeout: async () => {} }))
const secret = randomBytes(32)
const incident = vi.fn()
const post = vi.fn()
const input = { action: 'login' as const, email: ' A+B.C@example.invalid ', password: randomUUID() }
const gate = localAttempts({
  hmacKey: secret,
  databasePassword: randomUUID(),
  gateway: { kind: 'standalone' },
  incident,
})
const reply = (body: object, status = 200) => Response.json(body, { status })
function reserve() {
  vi.stubGlobal('fetch', post)
  query.mockResolvedValueOnce({ rows: [{ ticket: randomUUID() }] })
}
afterEach(() => vi.resetAllMocks())

describe('T06 admission and finalization', () => {
  it('separates purpose, dimension, key and exact local part', () => {
    const k = attemptKey(secret, 'login', 'address', 'a+b.c')
    expect(k).toHaveLength(32)
    for (const other of [
      attemptKey(secret, 'signup', 'address', 'a+b.c'),
      attemptKey(secret, 'login', 'origin', 'a+b.c'),
      attemptKey(randomBytes(32), 'login', 'address', 'a+b.c'),
      attemptKey(secret, 'login', 'address', 'a'),
    ])
      expect(k.equals(other)).toBe(false)
  })
  it('refuses a non-fixture and a short key before any I/O', async () => {
    vi.stubGlobal('fetch', post)
    expect((await gate.attempt({ ...input, email: 'a@example.org' })).state).toBe('unavailable')
    expect(() =>
      localAttempts({
        databasePassword: 'x',
        hmacKey: Buffer.alloc(1),
        gateway: { kind: 'standalone' },
        incident,
      }),
    ).toThrow()
    expect(query).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  })
  it('does not call Auth during suspension or database failure', async () => {
    vi.stubGlobal('fetch', post)
    query.mockResolvedValueOnce({ rows: [{ ticket: null }] }).mockRejectedValueOnce(new Error())
    expect((await gate.attempt(input)).state).toBe('denied')
    expect((await gate.attempt(input)).state).toBe('unavailable')
    expect(post).not.toHaveBeenCalled()
  })
  it.each([400, 422, 429, 500, 503, 0])(
    'classifies %i without another submission',
    async (status) => {
      reserve()
      query.mockResolvedValueOnce({ rows: [{ done: true }] })
      if (status) post.mockResolvedValueOnce(reply({ error_code: 'invalid_credentials' }, status))
      else post.mockRejectedValueOnce(new DOMException('', 'TimeoutError'))
      expect(await gate.attempt(input, 'X-Forwarded-For: ignored')).toEqual({ state: 'denied' })
      expect(query.mock.calls[0]![1][1]).toEqual(attemptKey(secret, 'login', 'origin', 'aggregate'))
      expect(query.mock.calls[0]![1][2]).toEqual(
        attemptKey(secret, 'login', 'address', 'a+b.c@example.invalid'),
      )
      expect(query.mock.calls[1]![1][3]).toBe([400, 422].includes(status) ? 'invalid' : 'uncertain')
      expect(post).toHaveBeenCalledTimes(1)
      expect(classify('login', status, 'email_not_confirmed')).toBe('uncertain')
      expect(classify('signup', status, 'invalid_credentials')).toBe('uncertain')
    },
  )
  it.each(['stale', 'failure', 'confirmed'])(
    'withholds new cookies until %s result',
    async (mode) => {
      reserve()
      const token = randomUUID()
      post.mockResolvedValueOnce(
        reply({
          access_token: token,
          refresh_token: randomUUID(),
          user: { email: 'a+b.c@example.invalid', email_confirmed_at: 'now' },
        }),
      )
      if (mode === 'failure') query.mockRejectedValueOnce(new Error())
      else query.mockResolvedValueOnce({ rows: [{ done: mode === 'confirmed' }] })
      post.mockResolvedValueOnce(reply({}, 503))
      const result = await gate.attempt(input)
      if (mode === 'confirmed') {
        expect(result.state).toBe('authenticated')
        expect(post).toHaveBeenCalledTimes(1)
      } else {
        expect(result).toEqual({ state: 'unavailable' })
        expect(post).toHaveBeenCalledTimes(2)
        expect(post.mock.calls[1]![0]).toMatch(/logout\?scope=local$/)
        expect(post.mock.calls[1]![1].headers.get('authorization') === 'Bearer ' + token).toBe(true)
        expect(incident).toHaveBeenCalledWith('cleanup_unconfirmed')
      }
    },
  )
})
