// @vitest-environment node
import { Socket } from 'node:net'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createFakeEmail, diagnostic } from '@/modules/email/server'
import { createResendAdapter, type ResendIntent } from '@/modules/email/server/providers/resend'

const report = vi.hoisted(() => vi.fn())
vi.mock('@sentry/nextjs', () => ({
  captureMessage: report,
  captureException: report,
  captureEvent: report,
  addBreadcrumb: report,
}))
const send = vi.fn<typeof fetch>()
const network = vi.fn((): never => {
  throw new Error('unexpected socket')
})
const providerId = crypto.randomUUID()
const ok = () => Response.json({ id: providerId })
function error(status: number, name: string, delay?: string) {
  return Response.json(
    { name, message: 'private-canary' },
    { status, headers: delay === undefined ? {} : { 'Retry-After': delay } },
  )
}
function setup(patch: Partial<ResendIntent> = {}) {
  const proof = Object.freeze({})
  const grant: ResendIntent = {
    logicalSendId: crypto.randomUUID(),
    correlationId: crypto.randomUUID(),
    issuedAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    template: 'transport-probe',
    version: 1,
    to: 'private-canary@example.invalid',
    subject: 'Preview',
    html: '<p>private-canary</p>',
    text: 'private-canary',
    ...patch,
  }
  const grants = new WeakMap([[proof, grant]])
  return { proof, grant, grants, submit: createResendAdapter(grants) }
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  vi.spyOn(Socket.prototype, 'connect').mockImplementation(network)
  for (const key of ['log', 'warn', 'error', 'info', 'debug', 'trace'] as const)
    vi.spyOn(console, key).mockImplementation(report)
  vi.stubEnv('EMAIL_PROVIDER', 'resend')
  vi.stubEnv('EMAIL_FROM', 'no-reply@mail.indiciocult.com.br')
  vi.stubEnv('RESEND_API_KEY', 're_private_canary')
  send.mockReset().mockImplementation(async () => ok())
  vi.stubGlobal('fetch', send)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  expect(network).not.toHaveBeenCalled()
  expect(report).not.toHaveBeenCalled()
})

it('T04 — nenhuma prova do fake, objeto forjado ou cópia serializada autoriza o transporte', async () => {
  const { proof, submit } = setup()
  const fake = createFakeEmail().authorize('sample')
  for (const foreign of [fake, fake.recipient, {}, structuredClone(proof)]) {
    expect(await submit(foreign)).toMatchObject({ status: 'NOT_SUBMITTED', code: 'UNAUTHORIZED' })
  }
  expect(send).not.toHaveBeenCalled()
})

it.each([
  { to: 'a@example.invalid,b@example.invalid' },
  { to: 'a@example.invalid\r\n' },
  { subject: 'a\n' },
  { subject: ' ' },
  { template: 'sample' },
  { template: 'recovery' },
  { html: 'a'.repeat(128001) },
  { html: '✉'.repeat(100000) },
  { logicalSendId: 'fake:v1:abc' },
  { issuedAt: NaN },
  { expiresAt: 0 },
  { headers: { bcc: 'a@example.invalid' } },
])('T04 — bloqueia envelope inválido antes de I/O (%#)', async (patch) => {
  const { submit, proof } = setup(patch as Partial<ResendIntent>)
  expect(await submit(proof)).toMatchObject({ status: 'NOT_SUBMITTED' })
  expect(send).not.toHaveBeenCalled()
})

it('T04 — ausência de configuração não reserva a intenção', async () => {
  const { submit, proof } = setup()
  vi.stubEnv('RESEND_API_KEY', undefined)
  expect(await submit(proof)).toMatchObject({ status: 'NOT_SUBMITTED', code: 'CONFIGURATION' })
  expect(send).not.toHaveBeenCalled()
  vi.stubEnv('RESEND_API_KEY', 're_restored')
  expect((await submit(proof)).status).toBe('ACCEPTED_BY_PROVIDER')
})

it('T05/T06 — uma chamada, inclusive concorrente, replay estável e conflito sem novo envio', async () => {
  const { submit, proof, grant } = setup()
  const results = await Promise.all(Array.from({ length: 12 }, () => submit(proof)))
  const result = await submit(proof)
  for (const other of results) expect(other).toBe(result)
  expect(Object.isFrozen(result)).toBe(true)
  expect(result).toEqual({
    correlationId: grant.correlationId,
    status: 'ACCEPTED_BY_PROVIDER',
    messageRef: expect.any(String),
  })
  expect(JSON.stringify(result)).not.toContain(providerId)
  expect(diagnostic(result)).toEqual({
    correlationId: grant.correlationId,
    status: 'ACCEPTED_BY_PROVIDER',
  })
  grant.subject = 'Outro'
  expect(await submit(proof)).toMatchObject({ code: 'CONFLICT' })
  expect(send).toHaveBeenCalledOnce()
  const [url, request] = send.mock.calls[0]!
  expect(url).toBe('https://api.resend.com/emails')
  expect(request).toMatchObject({
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer re_private_canary',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'email:v1:' + grant.logicalSendId,
    },
  })
  expect(JSON.parse(String(request?.body))).toEqual({
    from: 'Indicio Cult <no-reply@mail.indiciocult.com.br>',
    to: [grant.to],
    subject: 'Preview',
    html: grant.html,
    text: grant.text,
  })
})

it.each([{}, { id: 'bad' }, { id: null }, 'invalid', 'X'.repeat(17000)])(
  'T06 — protocolo inválido nunca confirma aceite (%#)',
  async (body) => {
    const { submit, proof } = setup()
    send.mockResolvedValueOnce(typeof body === 'string' ? new Response(body) : Response.json(body))
    expect((await submit(proof)).status).toBe('INDETERMINATE')
    expect(send).toHaveBeenCalledOnce()
  },
)

it.each([
  [400, 'validation_error', 'CONTENT'],
  [401, 'missing_api_key', 'CONFIGURATION'],
  [403, 'invalid_permission', 'CONFIGURATION'],
  [422, 'invalid_parameter', 'CONTENT'],
  [409, 'invalid_idempotent_request', 'CONFLICT'],
  [409, 'unexpected', 'UNKNOWN_OUTCOME'],
  [429, 'daily_quota_exceeded', 'QUOTA'],
  [429, 'monthly_quota_exceeded', 'QUOTA'],
] as const)('T07 — %i %s sem nova tentativa', async (status, name, code) => {
  const { submit, proof } = setup()
  send.mockResolvedValueOnce(error(status, name))
  expect(await submit(proof)).toMatchObject({ code })
  expect(send).toHaveBeenCalledOnce()
})

it.each(['30', '999999999999999999999', 'invalid', '-1'])(
  'T07 — não encurta Retry-After %s',
  async (delay) => {
    const { submit, proof } = setup()
    send.mockResolvedValueOnce(error(429, 'rate_limit_exceeded', delay))
    expect(await submit(proof)).toMatchObject({ status: 'REJECTED_TRANSIENT', code: 'RATE_LIMIT' })
    expect(send).toHaveBeenCalledOnce()
  },
)

it('T05/T07 — preserva bytes, chave e configuração entre tentativas e respeita Retry-After e jitter', async () => {
  const { submit, proof, grant } = setup()
  send
    .mockResolvedValueOnce(error(429, 'rate_limit_exceeded', '3'))
    .mockResolvedValueOnce(error(409, 'concurrent_idempotent_requests'))
  const result = submit(proof)
  await vi.advanceTimersByTimeAsync(2999)
  grant.to = 'other@example.invalid'
  vi.stubEnv('RESEND_API_KEY', 're_changed')
  expect(send).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(1000)
  expect(send).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect((await result).status).toBe('ACCEPTED_BY_PROVIDER')
  expect(send).toHaveBeenCalledTimes(3)
  for (const [, request] of send.mock.calls) {
    expect(request?.body).toBe(send.mock.calls[0]![1]?.body)
    expect(request?.headers).toEqual(send.mock.calls[0]![1]?.headers)
  }
})

it('T07 — o orçamento de 20s é global e uma recusa não apaga incerteza anterior', async () => {
  const { submit, proof } = setup()
  send
    .mockResolvedValueOnce(error(503, 'service_unavailable', '12'))
    .mockResolvedValueOnce(error(429, 'rate_limit_exceeded', '9'))
  const result = submit(proof)
  await vi.runAllTimersAsync()
  expect((await result).status).toBe('INDETERMINATE')
  expect(send).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('T07 — aborto a cada 5s e até três tentativas por intenção', async () => {
  const { submit, proof } = setup()
  send.mockImplementation(
    (_url, options) =>
      new Promise((_resolve, reject) =>
        options!.signal!.addEventListener('abort', () => reject(new Error('private-canary'))),
      ),
  )
  const result = submit(proof)
  await vi.advanceTimersByTimeAsync(4999)
  expect(send.mock.calls[0]![1]?.signal?.aborted).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(send.mock.calls[0]![1]?.signal?.aborted).toBe(true)
  await vi.runAllTimersAsync()
  expect((await result).status).toBe('INDETERMINATE')
  expect(send).toHaveBeenCalledTimes(3)
  expect(vi.getTimerCount()).toBe(0)
})

it('T08 — janela de 24h conservadora e validade da intenção limitam o retry', async () => {
  const day = 86_400_000
  for (const patch of [
    { issuedAt: Date.now() - day },
    { issuedAt: Date.now() + 1 },
    { expiresAt: Date.now() },
  ]) {
    const { submit, proof } = setup(patch)
    expect(await submit(proof)).toMatchObject({ code: 'EXPIRED' })
  }
  expect(send).not.toHaveBeenCalled()
  for (const patch of [{ issuedAt: Date.now() - day + 6000 }, { expiresAt: Date.now() + 1000 }]) {
    const { submit, proof } = setup(patch)
    send.mockResolvedValueOnce(error(503, 'application_error', '2'))
    expect((await submit(proof)).status).toBe('INDETERMINATE')
  }
  expect(send).toHaveBeenCalledTimes(2)
})

it('T08/T09 — perda da prova antes ou depois do I/O não dispara replay nem expõe dados', async () => {
  const { submit, proof, grant } = setup()
  const restarted = createResendAdapter(new WeakMap())
  expect((await restarted(proof)).status).toBe('NOT_SUBMITTED')
  send
    .mockRejectedValueOnce(new Error('private-canary'))
    .mockResolvedValueOnce(error(429, 'daily_quota_exceeded'))
  const pending = submit(proof)
  await vi.runAllTimersAsync()
  const result = await pending
  expect(diagnostic(result)).toEqual({
    status: 'INDETERMINATE',
    code: 'UNKNOWN_OUTCOME',
    correlationId: grant.correlationId,
  })
  expect(JSON.stringify(result)).not.toMatch(/canary|Bearer|example\.invalid/)
  expect(await submit(proof)).toBe(result)
  expect((await restarted(proof)).status).toBe('NOT_SUBMITTED')
  expect(send).toHaveBeenCalledTimes(2)
})

it('T05 — recriar o adaptador no mesmo escopo não renova a intenção', async () => {
  const { proof, grants, submit, grant } = setup()
  const result = await submit(proof)
  expect(await createResendAdapter(grants)(proof)).toBe(result)
  grant.logicalSendId = crypto.randomUUID()
  expect(await submit(proof)).toMatchObject({ code: 'CONFLICT' })
  expect(send).toHaveBeenCalledOnce()
})

it('T06 — resposta ambígua com ID não confirma aceite', async () => {
  const { submit, proof } = setup()
  send.mockResolvedValueOnce(Response.json({ id: providerId, error: 'unknown' }))
  expect((await submit(proof)).status).toBe('INDETERMINATE')
  expect(send).toHaveBeenCalledOnce()
})

it('T08 — perda da resposta após aceite simulado conserva chave e resultado', async () => {
  const { proof, submit } = setup()
  const accepted = new Set<string>()
  send.mockImplementation(async (_url, request) => {
    const key = new Headers(request?.headers).get('Idempotency-Key')!
    if (accepted.has(key)) return ok()
    accepted.add(key)
    throw new Error('lost response')
  })
  const pending = submit(proof)
  await vi.runAllTimersAsync()
  expect((await pending).status).toBe('ACCEPTED_BY_PROVIDER')
  expect(send).toHaveBeenCalledTimes(2)
  expect(accepted.size).toBe(1)
})
