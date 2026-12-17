// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { createFakeEmail, type AuthorizedSend } from '@/modules/email/server'
import { renderSynthetic } from '@/modules/email/server/validation'

it('T01 renders only the corresponding synthetic variant', () => {
  const fake = createFakeEmail()
  const sample = fake.authorize('sample')
  expect(renderSynthetic(sample)).toEqual({
    html: '<a href="https://example.invalid/sample">Exemplo</a>',
    text: 'Exemplo: https://example.invalid/sample',
  })
  expect(renderSynthetic(fake.authorize('control'))).toEqual({ html: '<p>1</p>', text: '1' })
})

it.each([
  { template: 'unknown' },
  { template: 'confirmation' },
  { template: 'recovery' },
  { version: 2 },
  { sender: 'other' },
  { sender: 'service\r\nBcc: extra@example.invalid' },
  { action: 'send' },
  { purpose: 'control' },
  { variables: {} },
  { variables: { count: 1 } },
  { variables: { count: 0 }, template: 'control', purpose: 'control' },
  ...['cc', 'bcc', 'attachments', 'headers', 'html', 'subject', 'to'].map((field) => ({
    [field]: 'other@example.invalid',
  })),
])('T01 rejects fields outside the closed schema (%#)', async (patch) => {
  const fake = createFakeEmail()
  expect(
    await fake.submit({ ...fake.authorize('sample'), ...patch } as AuthorizedSend),
  ).toMatchObject({ status: 'NOT_SUBMITTED' })
  expect(fake.attempts()).toBe(0)
})

it.each([
  { extra: true },
  { label: '' },
  { label: 'A'.repeat(65) },
  { label: '\r\n' },
  { label: '<b>teste</b>' },
  { label: '{{ .Token }}' },
  ...[
    'javascript:alert(1)',
    'https://user@example.invalid/sample',
    'https://example.invalid.test/sample',
    'https://example.invalid/control',
    'https://example.invalid/sample?redirect=https://other.invalid',
    'https://example.invalid/sample#next',
    'https://example.invalid/../sample',
  ].map((url) => ({ url })),
])('T01/T03 rejects unsafe variables, markup and noncanonical URLs (%#)', async (patch) => {
  const fake = createFakeEmail()
  const request = fake.authorize('sample')
  expect(
    await fake.submit({
      ...request,
      variables: { ...request.variables, ...patch },
    } as AuthorizedSend),
  ).toMatchObject({ status: 'NOT_SUBMITTED' })
  expect(fake.attempts()).toBe(0)
})

it('T02 rejects arbitrary addresses and serialized capabilities', async () => {
  const fake = createFakeEmail()
  expect(() => fake.authorize('bad\r\n@example.invalid' as 'sample')).toThrow('UNAUTHORIZED')
  const request = fake.authorize('sample')
  for (const recipient of [
    'sample@example.invalid',
    'bad',
    ['sample@example.invalid', 'control@example.invalid'],
    {},
    structuredClone(request.recipient),
  ]) {
    expect(await fake.submit({ ...request, recipient } as AuthorizedSend)).toMatchObject({
      status: 'NOT_SUBMITTED',
    })
  }
  expect(fake.attempts()).toBe(0)
})

it('T02 binds a proof to the principal, action, purpose and original deadline', async () => {
  const fake = createFakeEmail()
  const request = fake.authorize('sample')
  for (const patch of [
    { principal: 'control' },
    { expiresAt: request.expiresAt + 1 },
    { action: 'other' },
    { purpose: 'other' },
  ]) {
    expect(await fake.submit({ ...request, ...patch } as AuthorizedSend)).toMatchObject({
      status: 'NOT_SUBMITTED',
    })
  }
  vi.useFakeTimers()
  try {
    vi.setSystemTime(request.expiresAt)
    expect(await fake.submit(request)).toMatchObject({
      status: 'NOT_SUBMITTED',
      code: 'UNAUTHORIZED',
    })
  } finally {
    vi.useRealTimers()
  }
  expect(fake.attempts()).toBe(0)
})

it('T01/T09 fails closed for blank labels, throwing getters and unknown outcomes', () => {
  const request = createFakeEmail().authorize('sample')
  expect(
    renderSynthetic({ ...request, variables: { ...request.variables, label: '   ' } }),
  ).toBeNull()
  expect(
    renderSynthetic({
      ...request,
      get variables(): never {
        throw new Error('canary')
      },
    }),
  ).toBeNull()
  expect(() => createFakeEmail('canary' as 'INDETERMINATE')).toThrow('INVALID_OUTCOME')
})
