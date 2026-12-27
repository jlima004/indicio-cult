import 'server-only'
import { createHash } from 'node:crypto'
import { publicEnv } from '@/lib/env/public'

const host = '127.0.0.1:3000'
const site = 'http://' + host
const gateway = 'http://127.0.0.1:58321'

export function localDemo(headers: Pick<Headers, 'get'>, write = false) {
  // Compare runtime values with the literals Next embeds during compilation.
  const runtime = process.env
  const password = runtime.IDENTITY_DB_PASSWORD
  const secret = runtime.IDENTITY_HMAC
  const anon = publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (
    runtime.IDENTITY_LOCAL !== '1' ||
    headers.get('host') !== host ||
    runtime.NEXT_PUBLIC_SITE_URL !== site ||
    publicEnv.NEXT_PUBLIC_SITE_URL !== site ||
    runtime.NEXT_PUBLIC_SUPABASE_URL !== gateway ||
    publicEnv.NEXT_PUBLIC_SUPABASE_URL !== gateway ||
    runtime.NEXT_PUBLIC_SUPABASE_ANON_KEY !== anon ||
    runtime.IDENTITY_ANON_SHA256 !== createHash('sha256').update(anon).digest('hex') ||
    runtime.SENTRY_DSN ||
    runtime.NEXT_PUBLIC_SENTRY_DSN ||
    publicEnv.NEXT_PUBLIC_SENTRY_DSN ||
    !password ||
    !secret ||
    password === secret ||
    !(/^[a-f0-9]{64}$/.test(password) && /^[a-f0-9]{64}$/.test(secret)) ||
    (write &&
      (passive(headers) ||
        headers.get('origin') !== site ||
        headers.get('x-identity') !== '1' ||
        headers.get('content-type') !== 'application/json'))
  )
    return null
  return {
    databasePassword: password,
    hmacKey: Buffer.from(secret, 'hex'),
    gateway: { kind: 'cli' as const, anonKey: anon },
  }
}

export function callbackAllowed(request: Request) {
  const { headers } = request
  return request.method === 'GET' && !!localDemo(headers) && !passive(headers)
}
function passive(headers: Pick<Headers, 'get'>) {
  return (
    ['next-router-prefetch', 'next-router-segment-prefetch', 'rsc'].some(
      (h) => headers.get(h) !== null,
    ) ||
    ['purpose', 'sec-purpose', 'x-purpose', 'x-moz'].some((h) =>
      /prefetch|prerender/i.test(headers.get(h) ?? ''),
    )
  )
}
