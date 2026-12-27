import 'server-only'
import { randomUUID } from 'node:crypto'
import type { NextResponse } from 'next/server'
import type { Signup } from './attempts'
import { currentIntent, takeIntent, type Intent } from './return-intent'

const name = 'ic-signup'
const lifetime = 300
type Confirmation = Intent<'confirmation', Signup>
// Both route bundles share one local Node process. Restart or a different process fails closed.
const scope = globalThis as typeof globalThis & { localSignups?: Map<string, Confirmation> }
const pending = (scope.localSignups ??= new Map<string, Confirmation>())

function handle(request: Request) {
  const values = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((c) => c.trim())
    .filter((c) => c.startsWith(name + '='))
  if (values.length > 1) return null
  return values[0]?.slice(name.length + 1) ?? ''
}
export function beginSignup(request: Request, response: NextResponse) {
  const existing = handle(request)
  if (existing === null || currentIntent(pending, existing, Date.now())) return null
  if (pending.size >= 256) throw Error('capacity')
  const id = randomUUID()
  const intent: Confirmation = {
    purpose: 'confirmation',
    started: Date.now(),
    ttl: lifetime * 1000,
  }
  response.cookies.set(name, id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: lifetime })
  pending.set(id, intent)
  setTimeout(() => pending.delete(id), lifetime * 1000).unref()
  return (signup: Signup) => {
    intent.value ??= signup
  }
}

export function consumeSignup(request: Request, response: NextResponse) {
  const id = handle(request)
  if (id === null) return
  const signup = takeIntent(pending, id, 'confirmation', Date.now())
  if (id) response.cookies.set(name, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 })
  return signup
}

export async function exchangeSignup({ auth, email, subject }: Signup, code: string) {
  const { data, error } = await auth.exchangeCodeForSession(code)
  const session = data.session
  if (!session) throw Error('exchange')
  try {
    // Only inspect the access token returned directly by the fixed local Auth transport.
    const claims = JSON.parse(
      Buffer.from(session.access_token.split('.')[1]!, 'base64url').toString(),
    )
    const user = session.user
    if (
      error ||
      !user.email_confirmed_at ||
      user.id !== subject ||
      user.email !== email ||
      claims.sub !== subject ||
      claims.email !== email ||
      !Array.isArray(claims.amr) ||
      claims.amr.length !== 1 ||
      claims.amr[0].method !== 'email/signup'
    )
      throw Error('purpose')
  } finally {
    // Unlike signOut(), this reports even a missing session as an error.
    const result = await auth.admin.signOut(session.access_token, 'local')
    if (result.error) console.warn('identity', 'cleanup_unconfirmed')
  }
}
