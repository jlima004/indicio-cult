import 'server-only'

// The opaque browser capability selects a single server-owned verifier.
// The caller supplies the expected purpose from server configuration.
export type Intent<P extends string, T> = {
  readonly purpose: P
  readonly started: number
  readonly ttl: number
  value?: T
}

export function currentIntent<I extends Intent<string, unknown>>(
  pending: Map<string, I>,
  handle: string,
  now: number,
) {
  const intent = pending.get(handle)
  if (!intent) return
  const age = now - intent.started
  if (handle && age >= 0 && age < intent.ttl) return intent
  pending.delete(handle)
}

export function takeIntent<I extends Intent<string, unknown>>(
  pending: Map<string, I>,
  handle: string,
  purpose: string,
  now: number,
): I['value'] | undefined {
  const intent = currentIntent(pending, handle, now)
  // A conflicting or incomplete return also burns this capability, before any await.
  pending.delete(handle)
  if (intent?.purpose === purpose) return intent.value
}
