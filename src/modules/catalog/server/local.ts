import 'server-only'
import { readSync } from 'node:fs'
import { publicEnv } from '@/lib/env/public'

// O supervisor só escreve a confirmação no descritor herdado após conferir o socket.
export function localAccess(headers: Headers, run: string) {
  // Evita a substituição estática de acessos NEXT_PUBLIC_* pelo compilador.
  const runtime = Object.fromEntries(Object.entries(process.env))
  const host = '127.0.0.1:3219'
  const site = 'http://' + host
  if (
    runtime.CATALOG_LOCAL !== '1' ||
    runtime.CATALOG_MODE !== 'local-test' ||
    runtime.IDENTITY_LOCAL !== undefined ||
    runtime.SENTRY_DSN ||
    runtime.NEXT_PUBLIC_SENTRY_DSN ||
    publicEnv.NEXT_PUBLIC_SENTRY_DSN ||
    runtime.NEXT_PUBLIC_SITE_URL !== site ||
    publicEnv.NEXT_PUBLIC_SITE_URL !== site ||
    runtime.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:54321' ||
    publicEnv.NEXT_PUBLIC_SUPABASE_URL !== runtime.NEXT_PUBLIC_SUPABASE_URL ||
    runtime.NEXT_PUBLIC_SUPABASE_ANON_KEY !== 'ci-placeholder-anon-key' ||
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY !== runtime.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    runtime.SUPABASE_SERVICE_ROLE_KEY !== 'ci-unused-foundation-e2e' ||
    headers.get('host') !== host ||
    (headers.get('origin') ?? site) !== site ||
    headers.has('forwarded') ||
    (headers.get('x-forwarded-host') ?? host) !== host ||
    (headers.get('x-forwarded-port') ?? '3219') !== '3219' ||
    (headers.get('x-forwarded-proto') ?? 'http') !== 'http' ||
    (headers.get('x-forwarded-for') ?? '127.0.0.1') !== '127.0.0.1'
  )
    return false
  try {
    const proof = Buffer.alloc(128)
    const length = readSync(4, proof, 0, proof.length, 0)
    return proof.toString('utf8', 0, length) === [run, process.ppid, process.pid].join('/')
  } catch {
    return false
  }
}
