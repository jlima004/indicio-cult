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
  expiresAtMs?: number
  active: boolean
  purpose: 'customer' | 'recovery'
  eligible: boolean
}
type ReadSession = (principal: Readonly<Principal>) => Promise<SessionState | null>

// Only eligible password sessions produce a row. The RPC uses the same
// request client as getClaims and accepts no principal from the caller.
const projection = z.strictObject({
  subject: z.uuid(),
  sessionId: z.uuid(),
  createdAtMs: z.int().positive(),
  expiresAtMs: z.int().positive(),
})

type Resource<T> = {
  // Ler a posse do recurso no servidor. Vincular a operação ao mesmo recurso
  // e filtrar novamente pelo titular na consulta ou mutação final.
  owner: () => Promise<string | null>
  execute: (subject: string) => Promise<T>
}

type SessionDecision =
  | { status: 'denied' | 'unavailable' }
  | {
      status: 'eligible'
      sessionId: string
      subject: string
      expiresAtMs: number
      revalidate: () => Promise<boolean>
    }

export async function verifiedRequest(routeClient?: Awaited<ReturnType<typeof createClient>>) {
  const client = routeClient ?? (await createClient())
  const { data, error } = await client.auth.getClaims()
  if (error) return null
  if (!data) return null
  const parsed = customerClaims.safeParse(data.claims)
  if (!parsed.success || Date.now() >= parsed.data.exp * 1000) return null
  return { client, claims: parsed.data }
}

async function checkSession(
  read?: ReadSession,
  clientForRoute?: Awaited<ReturnType<typeof createClient>>,
): Promise<SessionDecision> {
  const request = await verifiedRequest(clientForRoute)
  if (!request) return { status: 'denied' }
  const { sub, session_id, exp } = request.claims
  const { client } = request
  async function current(): Promise<SessionState | null> {
    if (read) return read({ subject: sub, sessionId: session_id })
    const { data, error } = await client.rpc('identity_session')
    if (error) return null
    const parsed = projection.safeParse(data)
    if (!parsed.success) return null
    return { ...parsed.data, active: true, purpose: 'customer', eligible: true } as const
  }
  const state = await current()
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
  const expiresAtMs = Math.min(
    exp * 1000,
    state.createdAtMs + lifetimeMs,
    state.expiresAtMs ?? Infinity,
  )
  if (now >= expiresAtMs) return { status: 'denied' }
  const revalidate = async () => {
    const latest = await current()
    return (
      latest?.subject === sub &&
      latest.sessionId === session_id &&
      latest.active === true &&
      latest.purpose === 'customer' &&
      latest.eligible === true &&
      latest.createdAtMs === state.createdAtMs &&
      Date.now() < (latest.expiresAtMs ?? Infinity)
    )
  }
  return { status: 'eligible', sessionId: session_id, subject: sub, expiresAtMs, revalidate }
}

// Em RSC, chamar sob Suspense, fora de use cache. Retornar apenas a projeção pública.
export async function withCustomerResource<T>(resource: Resource<T>, read?: ReadSession) {
  const refused = { ok: false, message: 'Acesso indisponível.' } as const
  try {
    const session = await checkSession(read)
    if (session.status !== 'eligible') return refused
    if ((await resource.owner()) !== session.subject) return refused
    // A consulta de posse pode terminar após o vencimento do JWT ou da sessão.
    if (Date.now() >= session.expiresAtMs) return refused
    if (!(await session.revalidate()) || Date.now() >= session.expiresAtMs) return refused
    return { ok: true, value: await resource.execute(session.subject) } as const
  } catch {
    return refused
  }
}

export async function eligibleSession(client: Awaited<ReturnType<typeof createClient>>) {
  const session = await checkSession(undefined, client)
  return session.status === 'eligible' ? session : null
}
