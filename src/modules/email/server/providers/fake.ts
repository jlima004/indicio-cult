import 'server-only'
import { z } from 'zod'
import { messageRef, type SubmissionResult, type AuthorizedSend } from '../contracts'

export const fakeOutcome = z.enum([
  'ACCEPTED_BY_PROVIDER',
  'REJECTED_PERMANENT',
  'REJECTED_TRANSIENT',
  'INDETERMINATE',
])
export type FakeOutcome = z.infer<typeof fakeOutcome>

// Sem transporte. Uma referência sintética estável não representa entrega.
export function simulate(
  outcome: FakeOutcome,
  { logicalSendId, correlationId }: AuthorizedSend,
): SubmissionResult {
  switch (outcome) {
    case 'ACCEPTED_BY_PROVIDER':
      return { status: outcome, correlationId, messageRef: messageRef.parse(logicalSendId) }
    case 'REJECTED_PERMANENT':
      return { status: outcome, correlationId, code: 'CONTENT' }
    case 'REJECTED_TRANSIENT':
      return { status: outcome, correlationId, code: 'QUOTA' }
    case 'INDETERMINATE':
      return { status: outcome, correlationId, code: 'UNKNOWN_OUTCOME' }
    default:
      throw new Error('INVALID_OUTCOME')
  }
}
