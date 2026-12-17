import 'server-only'
import {
  correlationId,
  requestSchema,
  type AuthorizedSend,
  type SubmissionResult,
} from './contracts'
import { matchesGrant, renderSynthetic, parseRequest } from './validation'
import { simulate, fakeOutcome, type FakeOutcome } from './providers/fake'

export type { AuthorizedSend, SubmissionResult } from './contracts'

const issuedResults = new WeakSet<SubmissionResult>()

function seal(result: SubmissionResult) {
  issuedResults.add(result)
  return Object.freeze(result)
}

export function diagnostic(result: SubmissionResult) {
  if (!issuedResults.has(result))
    return { status: 'INVALID_RESULT' as const, correlationId: undefined }
  return {
    correlationId: result.correlationId,
    status: result.status,
    ...(Object.hasOwn(result, 'code') && 'code' in result ? { code: result.code } : {}),
  }
}

function reject(
  code: Extract<SubmissionResult, { status: 'NOT_SUBMITTED' }>['code'],
  id = correlationId.parse(crypto.randomUUID()),
) {
  return seal({ status: 'NOT_SUBMITTED', code, correlationId: id })
}

type Grant = {
  issued: AuthorizedSend
  address: string
  claim?: { payload: string; result: SubmissionResult }
}

// Apenas simulação local. Cada autorização cria uma nova intenção, sem identidade real.
// A referência do comprovante é a chave privada da instância e não sobrevive à serialização.
export function createFakeEmail(outcome: FakeOutcome = 'ACCEPTED_BY_PROVIDER') {
  if (!fakeOutcome.safeParse(outcome).success) throw new Error('INVALID_OUTCOME')
  const grants = new WeakMap<object, Grant>()
  let attempts = 0
  function authorize<P extends AuthorizedSend['principal']>(
    principal: P,
  ): Extract<AuthorizedSend, { template: P }> {
    if (principal !== 'sample' && principal !== 'control') throw new Error('UNAUTHORIZED')
    const id = crypto.randomUUID()
    const issued = requestSchema.parse({
      principal,
      recipient: Object.freeze({}),
      action: 'preview',
      sender: 'service',
      logicalSendId: id,
      correlationId: crypto.randomUUID(),
      idempotencyKey: `fake:v1:${id}`,
      expiresAt: Date.now() + 60_000,
      version: 1,
      template: principal,
      ...(principal === 'sample'
        ? {
            purpose: 'simulation',
            variables: { label: 'Exemplo', url: 'https://example.invalid/sample' },
          }
        : { purpose: 'control', variables: { count: 1 } }),
    })
    grants.set(issued.recipient, {
      issued,
      address: principal === 'sample' ? 'sample@example.invalid' : 'control@example.invalid',
    })
    return { ...issued, variables: { ...issued.variables } } as Extract<
      AuthorizedSend,
      { template: P }
    >
  }

  async function submit(input: AuthorizedSend): Promise<SubmissionResult> {
    const request = parseRequest(input)
    if (!request) return reject('INVALID')
    const grant = grants.get(request.recipient)
    if (!grant || !matchesGrant(request, grant.issued)) return reject('UNAUTHORIZED')
    // Dados Zod canônicos, sintéticos e efêmeros. Não persistir este payload.
    const payload = JSON.stringify([
      request.template,
      request.version,
      request.sender,
      grant.address,
      request.variables,
      renderSynthetic(request),
    ])
    if (grant.claim) {
      return grant.claim.payload === payload
        ? grant.claim.result
        : reject('CONFLICT', request.correlationId)
    }

    // Reserva síncrona antes da tentativa. Uma falha inesperada mantém o resultado incerto.
    grant.claim = {
      payload,
      result: seal({
        status: 'INDETERMINATE',
        code: 'UNKNOWN_OUTCOME',
        correlationId: request.correlationId,
      }),
    }
    attempts++
    try {
      grant.claim.result = seal(simulate(outcome, request))
    } catch {
      return grant.claim.result
    }
    return grant.claim.result
  }
  return { authorize, submit, attempts: () => attempts }
}
