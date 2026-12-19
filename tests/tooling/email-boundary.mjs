// Run from the project root with node tests/tooling/email-boundary.mjs.
// Both builds resolve the actual facade and the locked Next installation.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const next = createRequire(import.meta.url).resolve('next/dist/bin/next')
const fixture = mkdtempSync(resolve('.email-boundary-'))
const page = `
import { createFakeEmail } from '../../src/modules/email/server'
export default function Page() {
  return <main>{createFakeEmail().attempts()}</main>
}
`

const adapter = `
import { createResendAdapter } from '../../src/modules/email/server/providers/resend'
export default function Page() {
  return <main>{typeof createResendAdapter(new WeakMap())}</main>
}
`

function containsCanary(directory, marker) {
  const root = resolve(fixture, '.next', directory)
  const chunks = readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.js'))
  assert.ok(chunks.length, 'No JS chunks to inspect')
  return chunks.some((file) => readFileSync(resolve(root, file)).includes(marker))
}

function build(client, source, trace, marker) {
  writeFileSync(resolve(fixture, 'app/page.jsx'), (client ? "'use client'\n" : '') + source)
  const start = performance.now()
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [next, 'build', fixture], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, NEXT_TELEMETRY_DISABLED: '1' },
  })
  if (error) throw error
  console.log(
    `${client ? 'Client' : 'Server'} Component: exit ${status}, ${Math.round(performance.now() - start)}ms`,
  )
  if (!client) {
    assert.equal(status, 0, 'Server Component control failed')
    assert.ok(containsCanary('server', marker), 'Missing server-side canary')
    assert.ok(!containsCanary('static', marker), 'Email canary leaked to client')
    console.log('PASS: marker found only on server')
    return
  }

  const output = (stdout + stderr).replaceAll('\\', '/')
  assert.equal(status, 1, 'Expected a client compilation failure')
  assert.ok(output.includes(trace), 'Missing email module in trace')
  assert.ok(
    output.includes('server-only') && /Client Component/i.test(output),
    'Missing server-only diagnostic',
  )
  console.log('PASS: server-only rejected the email module in a Client Component')
}

try {
  mkdirSync(resolve(fixture, 'app'))
  writeFileSync(resolve(fixture, 'next.config.mjs'), 'export default {}')
  writeFileSync(
    resolve(fixture, 'app/layout.jsx'),
    'export default function Layout({ children }) { return <html><body>{children}</body></html> }',
  )
  for (const [source, trace, marker] of [
    [page, 'src/modules/email/server/index.ts', 'sample@example.invalid'],
    [adapter, 'src/modules/email/server/providers/resend.ts', 'https://api.resend.com/emails'],
  ]) {
    build(false, source, trace, marker)
    build(true, source, trace, marker)
  }
} finally {
  rmSync(fixture, { recursive: true, force: true })
}
