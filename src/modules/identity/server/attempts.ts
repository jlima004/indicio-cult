import 'server-only'

import { createHmac } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import { AuthClient } from '@supabase/supabase-js'
import { Pool } from 'pg'

type Action = 'login' | 'signup'
type Outcome = 'success' | 'invalid' | 'uncertain'
type Input = { action: Action; email: string; password: string }
type Session = { access_token: string; refresh_token: string }
type ResponseState =
  { state: 'denied' | 'requested' | 'unavailable' } | { state: 'authenticated'; session: Session }

export type Signup = { auth: InstanceType<typeof AuthClient>; email: string; subject: string }
type LocalSettings = {
  rememberSignup?: (signup: Signup) => void
  databasePassword: string
  hmacKey: Buffer
  // Only a disposable local stack. No caller-selected host, DSN, headers or URLs.
  gateway: { kind: 'cli'; anonKey: string } | { kind: 'standalone' }
  incident: (event: 'cleanup_unconfirmed' | 'auth_indeterminate' | 'database_unavailable') => void
}

export function attemptKey(
  key: Buffer,
  action: Action,
  scope: 'origin' | 'address',
  value: string,
) {
  return createHmac('sha256', key)
    .update(JSON.stringify(['identity-v1', action, scope, value]))
    .digest()
}

export function classify(action: Action, status: number, code: unknown): Outcome {
  if (action === 'login' && (status === 400 || status === 422) && code === 'invalid_credentials')
    return 'invalid'
  return 'uncertain'
}

// A private consumer supplies only a trusted synthetic label. Missing provenance shares a budget.
// No forwarded headers are read here.
export function localAttempts(settings: LocalSettings) {
  if (!settings.databasePassword || settings.hmacKey.length < 32)
    throw new Error('Invalid local setup')
  const key = Buffer.from(settings.hmacKey)
  const gateway = settings.gateway
  const cli = gateway.kind === 'cli'
  const pool = new Pool({
    host: '127.0.0.1',
    port: 58322,
    user: 'identity_limit_test',
    database: 'postgres',
    password: settings.databasePassword,
    ssl: false,
    connectionTimeoutMillis: 1500,
    statement_timeout: 2000,
    query_timeout: 3000,
    max: 4,
  })
  const incident = settings.incident
  pool.on('error', () => incident('database_unavailable'))
  function post(path: string, payload: object, token?: string) {
    const headers = new Headers({ 'content-type': 'application/json' })
    if (cli) headers.set('apikey', gateway.anonKey)
    if (token) headers.set('authorization', 'Bearer ' + token)
    return fetch('http://127.0.0.1:58321' + (cli ? '/auth/v1' : '') + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
  }

  function signupClient() {
    return new AuthClient({
      url: 'http://127.0.0.1:58321' + (cli ? '/auth/v1' : ''),
      headers: cli ? { apikey: gateway.anonKey } : {},
      flowType: 'pkce',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      fetch: (url, options) => {
        if (
          String(url).includes('/signup') &&
          JSON.parse(String(options?.body)).code_challenge_method !== 's256'
        )
          throw Error('PKCE')
        return fetch(url, {
          ...options,
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        })
      },
    })
  }

  async function discard(token: string) {
    try {
      const result = await post('/logout?scope=local', {}, token)
      if (result.ok) return
    } catch {
      /* one attempt only */
    }
    incident('cleanup_unconfirmed')
  }

  async function run(input: Input, origin?: string): Promise<ResponseState> {
    const { action, password } = input
    const email = input.email.trim().toLowerCase()
    const denied: ResponseState = { state: action === 'login' ? 'denied' : 'requested' }
    const unavailable: ResponseState = { state: 'unavailable' }
    if (
      (action !== 'login' && action !== 'signup') ||
      !/^[a-z0-9._+-]{1,64}@example\.invalid$/.test(email) ||
      !password ||
      (action === 'signup' && Array.from(password).length < 8)
    )
      return unavailable

    const address = attemptKey(key, action, 'address', email)
    const source = attemptKey(
      key,
      action,
      'origin',
      origin && /^fixture-[a-z0-9-]{1,48}$/.test(origin) ? origin : 'aggregate',
    )
    let ticket: string
    try {
      const result = await pool.query('select identity_limit.reserve($1,$2,$3) as ticket', [
        action,
        source,
        address,
      ])
      ticket = result.rows[0]?.ticket
      if (!ticket) return denied
    } catch {
      incident('database_unavailable')
      return unavailable
    }

    let outcome: Outcome = 'uncertain'
    let session: Session | undefined
    let freshToken: string | undefined
    let signup: Signup | undefined
    try {
      if (action === 'signup') {
        const auth = signupClient()
        const { data, error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: 'http://127.0.0.1:3000/auth/callback' },
        })
        freshToken = data.session?.access_token
        if (!error && !data.session && data.user?.id && data.user.email === email) {
          signup = { auth, email, subject: data.user.id }
          outcome = 'success'
        } else if (!error || !error.status || error.status >= 500) incident('auth_indeterminate')
      } else {
        const result = await post('/token?grant_type=password', {
          email,
          password,
        })
        const data = await result.json()
        if (result.ok && typeof data?.access_token === 'string' && data.access_token)
          freshToken = data.access_token
        if (
          result.ok &&
          freshToken &&
          typeof data?.refresh_token === 'string' &&
          data.refresh_token &&
          data.user?.email === email &&
          data.user.email_confirmed_at
        ) {
          session = { access_token: freshToken, refresh_token: data.refresh_token }
          outcome = 'success'
        } else {
          outcome = classify(action, result.status, data?.error_code)
          if (result.ok || result.status >= 500) incident('auth_indeterminate')
        }
      }
    } catch {
      incident('auth_indeterminate')
    }

    let committed = false
    try {
      const result = await pool.query('select identity_limit.finish($1,$2,$3,$4) as done', [
        action,
        address,
        ticket,
        outcome,
      ])
      committed = result.rows[0]?.done === true
    } catch {
      /* unknown commit, never repeat */
    }
    if (committed && signup) settings.rememberSignup?.(signup)
    if (committed && session) return { state: 'authenticated', session }
    if (freshToken) await discard(freshToken)
    if (!committed) {
      incident('database_unavailable')
      return unavailable
    }
    return denied
  }

  return {
    async attempt(input: Input, syntheticOrigin?: string): Promise<ResponseState> {
      const started = performance.now()
      const result = await run(input, syntheticOrigin)
      // Reduce the most obvious negative-path timing differences. No constant-time guarantee.
      if (result.state !== 'authenticated')
        await delay(Math.max(0, 500 - (performance.now() - started)))
      return result
    },
    close: () => pool.end(),
  }
}
