import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { publicEnv } from '@/lib/env/public'
import { createRouteClient } from '@/lib/supabase/server'
import { eligibleSession } from './authorization'

export const signOutCommands = z.union([
  z.strictObject({ action: z.literal('logout') }),
  z.strictObject({ action: z.literal('prepareLogout') }),
  z.strictObject({
    action: z.literal('logoutAll'),
    confirmed: z.literal(true),
    proof: z.string().regex(/^[a-f0-9]{64}$/),
  }),
])

type Scope = 'local' | 'global'
type Evidence = 'unsent' | 'unknown' | 'confirmed' | 'rejected'

// One observer per SSR client. Never treat the SDK's error:null as a receipt.
export function logoutTransport(origin: string, scope: Scope, send: typeof fetch = fetch) {
  let evidence: Evidence = 'unsent'
  const observe: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url !== origin + '/auth/v1/logout?scope=' + scope || init?.method !== 'POST')
      return send(input, init)
    if (evidence !== 'unsent') throw Error('Operação já enviada.')
    evidence = 'unknown'
    const response = await send(input, { ...init, redirect: 'error', cache: 'no-store' })
    evidence = response.status === 204 && !response.redirected ? 'confirmed' : 'rejected'
    return response
  }
  return { fetch: observe, result: (): Evidence => evidence }
}

export async function signOut(
  request: Request,
  input: z.infer<typeof signOutCommands>,
  key: Buffer,
) {
  const scope = input.action === 'logout' ? 'local' : 'global'
  const transport = logoutTransport(publicEnv.NEXT_PUBLIC_SUPABASE_URL, scope)
  const { client, finish } = await createRouteClient(transport.fetch)
  const names = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((c) => c.trim().split('=')[0]!)
    .filter((n) => /^sb-127-auth-token(?:\.\d+)?$/.test(n))
  function reply(state: string, status = 200, proof?: string) {
    return finish(NextResponse.json({ state, proof }, { status }))
  }
  if (scope === 'global') {
    try {
      if (
        names.length > 0 &&
        !(names.length === 1 && names[0] === 'sb-127-auth-token') &&
        !names.every((_, i) => names.includes('sb-127-auth-token.' + i))
      )
        return reply('denied', 403)
      const session = await eligibleSession(client)
      if (!session) return reply('denied', 403)
      // The proof stays in component memory. Recheck eligibility on both POSTs.
      const bucket = Math.floor(Date.now() / 60000)
      const proof = (minute: number) =>
        createHmac('sha256', key)
          .update(JSON.stringify(['logoutAll', session.subject, session.sessionId, minute]))
          .digest()
      if (input.action === 'prepareLogout')
        return reply('confirm', 200, proof(bucket).toString('hex'))
      if (
        input.action !== 'logoutAll' ||
        ![bucket, bucket - 1].some((t) =>
          timingSafeEqual(proof(t), Buffer.from(input.proof, 'hex')),
        )
      )
        return reply('denied', 403)
    } catch {
      console.warn('identity', scope, 'unsent')
      return reply('unavailable', 503)
    }
  }
  let success = false
  try {
    const { error } = await client.auth.signOut({ scope })
    success = !error && transport.result() === 'confirmed'
  } catch {
    // A lost response can follow a successful revocation.
  }
  if (!success) console.warn('identity', scope, 'pending', transport.result())
  const response = reply(
    success
      ? scope === 'global'
        ? 'allRevoked'
        : 'revoked'
      : scope === 'global'
        ? 'pending'
        : 'signedOut',
  )
  for (const name of names) response.cookies.set(name, '', { maxAge: 0, path: '/' })
  return response
}
