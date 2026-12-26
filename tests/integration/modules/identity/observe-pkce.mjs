// Local supervisor only. Before starting Next, set IDENTITY_PKCE_EVENTS to a
// fresh file path in a private directory and pass the same path to Playwright.
// node --import ./tests/integration/modules/identity/observe-pkce.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
import { channel } from 'node:diagnostics_channel'
import { openSync, writeSync } from 'node:fs'
import { isAbsolute } from 'node:path'

const path = process.env.IDENTITY_PKCE_EVENTS
const origin = 'http://127.0.0.1:58321'
if (
  !path ||
  !isAbsolute(path) ||
  process.env.IDENTITY_LOCAL !== '1' ||
  process.env.NEXT_PUBLIC_SITE_URL !== 'http://127.0.0.1:3000' ||
  process.env.NEXT_PUBLIC_SUPABASE_URL !== origin
)
  throw Error('Requires an isolated identity server')

// Only fixed markers cross the process boundary. No URL, body, headers or credentials.
const fd = openSync(path, 'wx', 0o600)
writeSync(fd, 'ready\n')
const calls = new WeakMap()
channel('undici:request:create').subscribe(({ request }) => {
  if (request.method !== 'POST' || String(request.origin) !== origin) return
  if (request.path === '/auth/v1/token?grant_type=pkce') {
    calls.set(request, 200)
    writeSync(fd, 'exchange\n')
  } else if (request.path === '/auth/v1/logout?scope=local') {
    calls.set(request, 204)
    writeSync(fd, 'logout\n')
  }
})
channel('undici:request:headers').subscribe(({ request, response }) => {
  const expected = calls.get(request)
  if (expected === undefined) return
  writeSync(fd, response.statusCode === expected ? expected + '\n' : 'failed\n')
  calls.delete(request)
})
