import 'server-only'
import { z } from 'zod'
import { getResendConfig } from '../../../../lib/env/email'
import { correlationId, type SubmissionResult } from '../contracts'
import { seal } from '../result'
import { classify, runAttempts, unknownOutcome, windowMs, type Decision } from './resend-policy'

const intent = z.strictObject({
  logicalSendId: z.uuidv4(),
  correlationId,
  issuedAt: z.int().positive(),
  expiresAt: z.int().positive(),
  // Sem catálogo de negócio. Nem as variantes do fake nem Auth são admissíveis.
  template: z.literal('transport-probe'),
  version: z.literal(1),
  to: z.email().max(254),
  subject: z
    .string()
    .min(1)
    .max(200)
    .refine((value) => value.trim().length > 0)
    .regex(/^[^\r\n\0]+$/),
  html: z.string().min(1).max(128_000),
  text: z.string().min(1).max(128_000),
})
export type ResendIntent = z.input<typeof intent>
type Claim = { fingerprint: string; result: Promise<SubmissionResult> }
// Uma tabela de provas por intenção. A reserva acompanha o emissor mesmo se
// o adaptador for recriado e é coletável quando o escopo deixa de existir.
const reservations = new WeakMap<WeakMap<object, ResendIntent>, Claim>()

// Limite independente de Content-Length (inclui respostas comprimidas).
async function readBody(response: Response): Promise<unknown> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return JSON.parse(text + decoder.decode())
      size += value.byteLength
      if (size > 16_384) return null
      text += decoder.decode(value, { stream: true })
    }
  } catch {
    return null
  } finally {
    void reader.cancel().catch(() => {})
  }
}

async function post(request: RequestInit, timeout: number): Promise<Decision> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch('https://api.resend.com/emails', {
      ...request,
      signal: controller.signal,
      redirect: 'error',
      cache: 'no-store',
    })
    const body = await readBody(response)
    if (controller.signal.aborted) return { outcome: unknownOutcome }
    return classify(response, body)
  } catch {
    return { outcome: unknownOutcome, retryMs: 0 }
  } finally {
    clearTimeout(timer)
  }
}

function reject(
  code: Extract<SubmissionResult, { status: 'NOT_SUBMITTED' }>['code'],
  id = correlationId.parse(crypto.randomUUID()),
) {
  return seal({ status: 'NOT_SUBMITTED', code, correlationId: id })
}

// Interno ao servidor, por escopo de autorização de curta duração. Só o emissor
// confiável pode registrar provas por referência. Nenhum consumer é ligado em C.
export function createResendAdapter(grants: WeakMap<object, ResendIntent>) {
  return async function submit(proof: object): Promise<SubmissionResult> {
    try {
      const grant = grants.get(proof)
      if (!grant) return reject('UNAUTHORIZED')
      const parsed = intent.safeParse(grant)
      if (!parsed.success) return reject('INVALID')
      const data = parsed.data
      const {
        logicalSendId,
        correlationId: id,
        issuedAt,
        expiresAt,
        to,
        subject,
        html,
        text,
      } = data
      // A emissão antecede o primeiro I/O. Não reiniciar a janela em um retry.
      const deadline = Math.min(expiresAt, issuedAt + windowMs - 5_000)
      const now = Date.now()
      if (now < issuedAt || now >= deadline) return reject('EXPIRED', id)
      // Dados efêmeros validados, jamais registrados em telemetria ou em disco.
      const fingerprint = JSON.stringify(data)
      const claim = reservations.get(grants)
      if (claim) return claim.fingerprint === fingerprint ? claim.result : reject('CONFLICT', id)
      const config = getResendConfig()
      if (!config) return reject('CONFIGURATION', id)
      const body = JSON.stringify({
        from: `Indicio Cult <${config.EMAIL_FROM}>`,
        to: [to],
        subject,
        html,
        text,
      })
      if (Buffer.byteLength(body) > 256 * 1024) return reject('INVALID', id)
      const request = {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `email:v1:${logicalSendId}`,
        },
        body,
      }
      // Publicar a reserva antes de chamar fetch, inclusive se houver reentrada.
      const result = Promise.resolve()
        .then(() => runAttempts(deadline, (timeout) => post(request, timeout)))
        .then((outcome) => seal({ ...outcome, correlationId: id }))
        .catch(() => seal({ ...unknownOutcome, correlationId: id }))
      reservations.set(grants, { fingerprint, result })
      return result
    } catch {
      return reject('INVALID')
    }
  }
}
