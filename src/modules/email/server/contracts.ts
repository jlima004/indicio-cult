import 'server-only'
import { z } from 'zod'

const logicalSendId = z.uuidv4().brand<'LogicalSendId'>()
export const correlationId = z.uuidv4().brand<'CorrelationId'>()
const idempotencyKey = z
  .string()
  .regex(/^fake:v1:[a-f0-9-]{36}$/)
  .brand<'IdempotencyKey'>()
export const messageRef = z.uuidv4().brand<'MessageRef'>()

const envelope = {
  logicalSendId,
  correlationId,
  idempotencyKey,
  recipient: z
    .custom<object>((value) => typeof value === 'object' && value !== null && !Array.isArray(value))
    .brand<'AuthorizedRecipient'>(),
  expiresAt: z.int().positive(),
  principal: z.enum(['sample', 'control']),
  action: z.literal('preview'),
  sender: z.literal('service'),
}

// Apenas exercícios do contrato. Não há variante Auth nem envio de negócio.
export const requestSchema = z.discriminatedUnion('template', [
  z.strictObject({
    ...envelope,
    template: z.literal('sample'),
    version: z.literal(1),
    purpose: z.literal('simulation'),
    variables: z.strictObject({
      label: z
        .string()
        .min(1)
        .refine((value) => value.trim().length > 0)
        .max(64)
        .regex(/^[\p{L}\p{N} ]+$/u),
      url: z.literal('https://example.invalid/sample'),
    }),
  }),
  z.strictObject({
    ...envelope,
    template: z.literal('control'),
    version: z.literal(1),
    purpose: z.literal('control'),
    variables: z.strictObject({ count: z.int().min(1).max(10) }),
  }),
])

export type AuthorizedSend = z.infer<typeof requestSchema>
export type SubmissionResult = { correlationId: AuthorizedSend['correlationId'] } & (
  | { status: 'ACCEPTED_BY_PROVIDER'; messageRef: z.infer<typeof messageRef> }
  | { status: 'NOT_SUBMITTED'; code: 'INVALID' | 'UNAUTHORIZED' | 'CONFLICT' }
  | { status: 'REJECTED_PERMANENT'; code: 'CONTENT' }
  | { status: 'REJECTED_TRANSIENT'; code: 'QUOTA' }
  | { status: 'INDETERMINATE'; code: 'UNKNOWN_OUTCOME' }
)
