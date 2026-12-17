// @vitest-environment node
import dgram from 'node:dgram'
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { Socket } from 'node:net'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const telemetry = vi.hoisted(() => vi.fn())
vi.mock('@sentry/nextjs', () => ({
  captureException: telemetry,
  captureEvent: telemetry,
  captureMessage: telemetry,
  addBreadcrumb: telemetry,
  setContext: telemetry,
  setUser: telemetry,
}))

const denyNetwork = vi.fn((): never => {
  throw new Error('Egress proibido')
})

beforeEach(() => {
  denyNetwork.mockClear()
  telemetry.mockClear()
  // Instalar antes do import. Contar tentativas mesmo que o módulo capture a falha.
  vi.spyOn(globalThis, 'fetch').mockImplementation(denyNetwork)
  vi.spyOn(http, 'request').mockImplementation(denyNetwork)
  vi.spyOn(https, 'request').mockImplementation(denyNetwork)
  vi.spyOn(Socket.prototype, 'connect').mockImplementation(denyNetwork)
  vi.spyOn(dgram.Socket.prototype, 'send').mockImplementation(denyNetwork)
  vi.spyOn(dns, 'lookup').mockImplementation(denyNetwork)
  for (const method of ['log', 'error', 'warn', 'info', 'debug', 'trace'] as const) {
    vi.spyOn(console, method).mockImplementation(telemetry)
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  expect(denyNetwork.mock.calls.length).toBe(0)
  expect(telemetry.mock.calls.length).toBe(0)
})

it('T04/T09 — os sensores registram até uma tentativa interceptada e suprimida', async () => {
  const sentry = await import('@sentry/nextjs')
  expect(() => fetch('data:,controle')).toThrow('Egress proibido')
  sentry.addBreadcrumb({ message: 'controle' })
  console.warn('controle')
  expect(denyNetwork).toHaveBeenCalledOnce()
  expect(telemetry).toHaveBeenCalledTimes(2)
  denyNetwork.mockClear()
  telemetry.mockClear()
})

it('T02/T05 — impede usar provas de outra instância ou trocar identidades após o aceite', async () => {
  const { createFakeEmail } = await import('@/modules/email/server')
  const fake = createFakeEmail()
  const first = fake.authorize('sample')
  const other = fake.authorize('sample')
  expect((await fake.submit(first)).status).toBe('ACCEPTED_BY_PROVIDER')
  for (const forged of [
    createFakeEmail().authorize('sample'),
    structuredClone(first),
    { ...first, recipient: other.recipient },
    { ...first, logicalSendId: other.logicalSendId },
    { ...first, idempotencyKey: other.idempotencyKey },
    { ...first, correlationId: other.correlationId },
  ]) {
    expect((await fake.submit(forged)).status).toBe('NOT_SUBMITTED')
  }
  expect(fake.attempts()).toBe(1)
})

it('T04/T09 — rejeita sem propagar conteúdo, exceção ou correlação externa', async () => {
  const { createFakeEmail, diagnostic } = await import('@/modules/email/server')
  const fake = createFakeEmail()
  const request = fake.authorize('sample')
  const privateData = {
    recipient: 'canary@example.invalid',
    url: 'https://example.invalid/sample?token=canary',
    headers: { Authorization: 'Bearer canary' },
    body: 'canary',
  }
  const externalId = 'badbadba-dbad-4bad-8bad-badbadbadbad'
  for (const input of [
    { ...request, ...privateData },
    { ...request, correlationId: externalId },
    {
      ...request,
      get variables(): never {
        throw new Error('canary')
      },
    },
  ]) {
    const result = await fake.submit(input as typeof request)
    expect(result.status).toBe('NOT_SUBMITTED')
    expect(result.correlationId).not.toBe(externalId)
    expect(JSON.stringify([result, diagnostic(result)])).not.toMatch(/canary|example\.invalid/)
  }
  expect(fake.attempts()).toBe(0)
})

it.each([
  'ACCEPTED_BY_PROVIDER',
  'REJECTED_PERMANENT',
  'REJECTED_TRANSIENT',
  'INDETERMINATE',
] as const)('T04/T05/T09 — %s sem rede ou telemetria e sem envenenar o replay', async (status) => {
  const { createFakeEmail, diagnostic } = await import('@/modules/email/server')
  const fake = createFakeEmail(status)
  const request = fake.authorize('sample')
  const result = await fake.submit(request)
  expect(result.status).toBe(status)
  const record = diagnostic(result)
  expect(record).toMatchObject({ correlationId: request.correlationId, status })
  const forged = { ...result, body: 'canary', code: 'canary' }
  expect(diagnostic(forged as typeof result)).toEqual({ status: 'INVALID_RESULT' })
  expect(record).not.toHaveProperty('messageRef')
  expect(JSON.stringify([record, result])).not.toMatch(/example\.invalid|Exemplo/)
  Reflect.set(result, 'status', 'NOT_SUBMITTED')
  expect((await fake.submit(request)).status).toBe(status)
  expect(fake.attempts()).toBe(1)
})

it('T05/T09 — preserva a incerteza se a tentativa lançar antes de devolver o resultado', async () => {
  const { createFakeEmail, diagnostic } = await import('@/modules/email/server')
  const provider = await import('@/modules/email/server/providers/fake')
  const fake = createFakeEmail()
  const request = fake.authorize('sample')
  const dispatch = vi.spyOn(provider, 'simulate').mockImplementationOnce(() => {
    throw new Error('canary@example.invalid')
  })
  const result = await fake.submit(request)
  expect(result).toStrictEqual({
    status: 'INDETERMINATE',
    code: 'UNKNOWN_OUTCOME',
    correlationId: request.correlationId,
  })
  expect(diagnostic(result)).toEqual(result)
  expect(await fake.submit(request)).toEqual(result)
  expect(dispatch).toHaveBeenCalledOnce()
})

it('T04 — gera previews Auth locais sem transporte ou telemetria', async () => {
  const { confirmationPreview, recoveryPreview } =
    await import('@/modules/email/server/templates/auth')
  for (const preview of [confirmationPreview, recoveryPreview]) {
    expect(preview.html).toContain('https://example.invalid/')
    expect(preview.text).toContain('https://example.invalid/')
  }
})
