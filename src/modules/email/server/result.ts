import 'server-only'
import { resultSchema, type SubmissionResult } from './contracts'

const issuedResults = new WeakSet<SubmissionResult>()

export function seal(result: SubmissionResult) {
  const parsed = resultSchema.safeParse(result)
  if (!parsed.success) throw new Error('INVALID_RESULT')
  issuedResults.add(parsed.data)
  return Object.freeze(parsed.data)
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
