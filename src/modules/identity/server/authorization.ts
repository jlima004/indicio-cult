import 'server-only'

import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

const lifetimeMs = 30 * 24 * 60 * 60 * 1000
const customerClaims = z.object({
  sub: z.uuid(),
  session_id: z.uuid(),
  role: z.literal('authenticated'),
  is_anonymous: z.literal(false),
  exp: z.int().positive(),
})

type Principal = { subject: string; sessionId: string }
type SessionState = Principal & {
  createdAtMs: number
  active: boolean
  purpose: 'customer' | 'recovery'
  eligible: boolean
}
type ReadSession = (principal: Readonly<Principal>) => Promise<SessionState | null>

// H-I01: o schema público ainda não oferece evidência atual de sessão e conta.
const unavailable: ReadSession = async () => null

type Resource<T> = {
  // Ler a posse do recurso no servidor. Vincular a operação ao mesmo recurso
  // e filtrar novamente pelo titular na consulta ou mutação final.
  owner: () => Promise<string | null>
  execute: (subject: string) => Promise<T>
}

type SessionDecision =
  | { status: 'denied' | 'unavailable' }
  | { status: 'eligible'; subject: string; expiresAtMs: number }

export async function verifiedRequest() {
  const client = await createClient()
  const { data, error } = await client.auth.getClaims()
  if (error) return null
  if (!data) return null
  const parsed = customerClaims.safeParse(data.claims)
  if (!parsed.success || Date.now() >= parsed.data.exp * 1000) return null
  return { client, claims: parsed.data }
}

async function checkSession(read: ReadSession): Promise<SessionDecision> {
  const request = await verifiedRequest()
  if (!request) return { status: 'denied' }
  const { sub, session_id, exp } = request.claims
  const state = await read({ subject: sub, sessionId: session_id })
  if (!state) return { status: 'unavailable' }
  const now = Date.now()
  if (
    state.subject !== sub ||
    state.sessionId !== session_id ||
    state.active !== true ||
    state.purpose !== 'customer' ||
    state.eligible !== true ||
    !Number.isSafeInteger(state.createdAtMs) ||
    state.createdAtMs > now
  )
    return { status: 'denied' }
  const expiresAtMs = Math.min(exp * 1000, state.createdAtMs + lifetimeMs)
  if (now >= expiresAtMs) return { status: 'denied' }
  return { status: 'eligible', subject: sub, expiresAtMs }
}

// Em RSC, chamar sob Suspense, fora de use cache. Retornar apenas a projeção pública.
export async function withCustomerResource<T>(
  resource: Resource<T>,
  read: ReadSession = unavailable,
) {
  const refused = { ok: false, message: 'Acesso indisponível.' } as const
  try {
    const session = await checkSession(read)
    if (session.status !== 'eligible') return refused
    if ((await resource.owner()) !== session.subject) return refused
    // A consulta de posse pode terminar após o vencimento do JWT ou da sessão.
    if (Date.now() >= session.expiresAtMs) return refused
    return { ok: true, value: await resource.execute(session.subject) } as const
  } catch {
    return refused
  }
}
