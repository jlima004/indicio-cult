import 'server-only'
import { requestSchema, type AuthorizedSend } from './contracts'

export function parseRequest(input: unknown) {
  try {
    const parsed = requestSchema.safeParse(input)
    return parsed.success ? parsed.data : null
  } catch {
    // Objetos não confiáveis podem lançar ao acessar suas propriedades.
    return null
  }
}

// Revalida a entrada mesmo em uso isolado. O alfabeto não inclui markup e o href é literal.
export function renderSynthetic(input: AuthorizedSend) {
  const request = parseRequest(input)
  if (!request) return null
  if (request.template === 'sample') {
    const { label, url } = request.variables
    return { html: `<a href="${url}">${label}</a>`, text: `${label}: ${url}` }
  }
  const text = String(request.variables.count)
  return { html: `<p>${text}</p>`, text }
}

export function matchesGrant(request: AuthorizedSend, issued: AuthorizedSend) {
  return (
    request.principal === issued.principal &&
    request.action === issued.action &&
    request.purpose === issued.purpose &&
    request.template === issued.template &&
    request.version === issued.version &&
    request.sender === issued.sender &&
    request.logicalSendId === issued.logicalSendId &&
    request.correlationId === issued.correlationId &&
    request.idempotencyKey === issued.idempotencyKey &&
    request.expiresAt === issued.expiresAt &&
    Date.now() < issued.expiresAt
  )
}
