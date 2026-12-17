// @vitest-environment node
import { expect, it } from 'vitest'
import { createFakeEmail } from '@/modules/email/server'

it.each([
  'ACCEPTED_BY_PROVIDER',
  'REJECTED_PERMANENT',
  'REJECTED_TRANSIENT',
  'INDETERMINATE',
] as const)('T04/T05 returns %s once even across concurrent submissions', async (status) => {
  const fake = createFakeEmail(status)
  const request = fake.authorize('sample')
  const results = await Promise.all(Array.from({ length: 12 }, () => fake.submit({ ...request })))
  const replay = await fake.submit(request)
  expect(replay).toMatchObject({ status, correlationId: request.correlationId })
  for (const result of results) expect(result).toEqual(replay)
  expect(fake.attempts()).toBe(1)
})

it('T05 rejects conflicts and preserves the first payload, including an unknown outcome', async () => {
  const fake = createFakeEmail('INDETERMINATE')
  const request = fake.authorize('control')
  const first = fake.submit(request)
  const conflict = await fake.submit({ ...request, variables: { count: 2 } })
  expect(conflict).toMatchObject({ status: 'NOT_SUBMITTED', code: 'CONFLICT' })
  expect(await first).toMatchObject({ status: 'INDETERMINATE' })
  expect(await fake.submit(request)).toEqual(await first)
  expect(fake.attempts()).toBe(1)
})
