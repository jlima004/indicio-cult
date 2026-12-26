import { NextResponse } from 'next/server'
import { z } from 'zod'
import { track } from '@/lib/analytics/track'
import { createRouteClient } from '@/lib/supabase/server'
import { sessionResponse } from '@/lib/supabase/response'
import { beginSignup, consumeSignup } from '@/modules/identity/server/confirmation'
import { localDemo } from '@/modules/identity/server/demo'
import { localAttempts } from '@/modules/identity/server/attempts'
import { completeProfile, mySituation } from '@/modules/identity/server/profile'

const command = z.union([
  z.strictObject({
    action: z.enum(['login', 'signup']),
    email: z.string(),
    password: z.string().min(1),
  }),
  z.strictObject({
    action: z.literal('complete'),
    displayName: z.string(),
    version: z.string().min(1),
    accepted: z.literal(true),
  }),
  z.strictObject({ action: z.literal('logout') }),
  z.strictObject({ action: z.literal('restart') }),
])
function reply(state: string, status = 200) {
  return sessionResponse().finish(NextResponse.json({ state }, { status }))
}
export async function POST(request: Request) {
  const settings = localDemo(request.headers, true)
  if (!settings || new URL(request.url).search) return reply('unavailable', 404)
  const size = Number(request.headers.get('content-length'))
  if (!Number.isInteger(size) || size < 1 || size > 8192 || request.headers.has('content-encoding'))
    return reply('unavailable', 400)
  const result = command.safeParse(await request.json().catch(() => null))
  if (!result.success) return reply('unavailable', 400)
  const input = result.data
  try {
    if (input.action === 'restart') {
      const response = reply('restart')
      consumeSignup(request, response)
      return response
    }
    if (input.action === 'complete') {
      const { displayName, version, accepted } = input
      const outcome = await completeProfile({ displayName, version, accepted })
      if (outcome === 'present_again') return reply('changed')
      if (outcome === 'created') track('sign_up', {})
      return reply(outcome && (await mySituation())?.eligible ? 'home' : 'unavailable')
    }
    if (input.action === 'logout') {
      const { client, finish } = await createRouteClient()
      try {
        const { error } = await client.auth.signOut({ scope: 'local' })
        return finish(reply(error ? 'unavailable' : 'signedOut'))
      } catch {
        return finish(reply('unavailable'))
      }
    }
    if (input.action === 'signup' && Array.from(input.password).length < 8) return reply('short')
    if (process.env.IDENTITY_LOCAL_PAUSE === '1') return reply('pause')
    const requested = reply('requested')
    const rememberSignup = input.action === 'signup' ? beginSignup(request, requested) : undefined
    if (rememberSignup === null) return requested
    const gate = localAttempts({
      rememberSignup,
      ...settings,
      incident: (event) => console.warn('identity', event),
    })
    const attempt = await gate.attempt(input).finally(() => gate.close())
    if (input.action === 'signup' && attempt.state === 'requested') return requested
    if (attempt.state !== 'authenticated') return reply(attempt.state)
    const { client, finish } = await createRouteClient()
    try {
      const { data, error } = await client.auth.setSession(attempt.session)
      if (!error && data.session) return finish(reply('continue'))
    } catch {
      /* discard pending writes below */
    }
    // Never merge the failed exchange into an earlier browser session.
    const failure = finish(reply('unavailable'))
    failure.headers.delete('set-cookie')
    return failure
  } catch {
    return reply('unavailable')
  }
}
