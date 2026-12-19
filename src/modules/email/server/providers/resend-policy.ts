import 'server-only'
import { z } from 'zod'
import { messageRef, type SubmissionResult } from '../contracts'

type WithoutCorrelation<T> = T extends unknown ? Omit<T, 'correlationId'> : never
export type Outcome = WithoutCorrelation<SubmissionResult>
export type Decision = { outcome: Outcome; retryMs?: number }
export const unknownOutcome = { status: 'INDETERMINATE', code: 'UNKNOWN_OUTCOME' } as const
const accepted = z.strictObject({ id: z.uuid() })
const failure = z.object({ name: z.string() })

// Retry-After do Resend usa segundos. Nunca encurtar um prazo desconhecido ou excessivo.
function retry(response: Response, outcome: Outcome): Decision {
  const value = response.headers.get('retry-after')
  if (value === null) return { outcome, retryMs: 0 }
  if (!/^\d+$/.test(value)) return { outcome }
  return { outcome, retryMs: Number(value) * 1000 }
}

export function classify(response: Response, body: unknown): Decision {
  const status = response.status
  if (response.ok) {
    // O ID externo nunca sai do adaptador. A referência local vive só na reserva.
    const result = accepted.safeParse(body)
    return result.success
      ? {
          outcome: {
            status: 'ACCEPTED_BY_PROVIDER',
            messageRef: messageRef.parse(crypto.randomUUID()),
          },
        }
      : { outcome: unknownOutcome }
  }
  if (status >= 500) return retry(response, unknownOutcome)
  const error = failure.safeParse(body)
  if (!error.success) return { outcome: unknownOutcome }
  const name = error.data.name
  if (status === 409) {
    if (name === 'concurrent_idempotent_requests') return retry(response, unknownOutcome)
    if (name === 'invalid_idempotent_request')
      return { outcome: { status: 'REJECTED_PERMANENT', code: 'CONFLICT' } }
  }
  if (status === 429) {
    if (name === 'rate_limit_exceeded')
      return retry(response, { status: 'REJECTED_TRANSIENT', code: 'RATE_LIMIT' })
    if (name === 'daily_quota_exceeded' || name === 'monthly_quota_exceeded')
      return { outcome: { status: 'REJECTED_TRANSIENT', code: 'QUOTA' } }
  }
  if (status === 401 || status === 403)
    return { outcome: { status: 'REJECTED_PERMANENT', code: 'CONFIGURATION' } }
  if (status === 400 || status === 422)
    return { outcome: { status: 'REJECTED_PERMANENT', code: 'CONTENT' } }
  return { outcome: unknownOutcome }
}

export const windowMs = 24 * 60 * 60 * 1000
const maxAttempts = 3
const budgetMs = 20_000
const timeoutMs = 5_000

export async function runAttempts(
  expiresAt: number,
  attempt: (timeout: number) => Promise<Decision>,
): Promise<Outcome> {
  const start = performance.now()
  const remaining = () => Math.min(budgetMs - (performance.now() - start), expiresAt - Date.now())
  let last: Outcome = { status: 'NOT_SUBMITTED', code: 'EXPIRED' }
  let uncertain = false
  for (let index = 0; index < maxAttempts; index++) {
    const timeout = Math.min(timeoutMs, Math.floor(remaining()))
    if (timeout <= 0) break
    const { outcome, retryMs } = await attempt(timeout)
    if (outcome.status === 'ACCEPTED_BY_PROVIDER') return outcome
    // Uma recusa posterior não resolve uma tentativa cujo aceite se perdeu.
    uncertain ||= outcome.status === 'INDETERMINATE'
    last = uncertain ? unknownOutcome : outcome
    if (retryMs === undefined || index + 1 === maxAttempts) break
    const jitter = Math.floor(Math.random() * Math.min(8000, 1000 * 2 ** index))
    const wait = Math.max(retryMs, jitter)
    if (wait >= remaining()) break
    await new Promise<void>((resolve) => setTimeout(resolve, wait))
  }
  return last
}
