import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, readlinkSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

export const host = '127.0.0.1'
export const port = 3219
export const site = 'http://' + host + ':' + port
export const base = {
  PATH: process.env.PATH,
  NEXT_PUBLIC_SITE_URL: site,
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'ci-placeholder-anon-key',
  NEXT_PUBLIC_SENTRY_DSN: '',
  NEXT_TELEMETRY_DISABLED: '1',
  APP_VERSION: 'local',
}

export async function vacant(address) {
  assert.equal(address, host)
  const server = createServer()
  server.listen(port, address)
  await once(server, 'listening')
  server.close()
  await once(server, 'close')
}

function owns(pid) {
  const dir = '/proc/' + pid + '/fd/'
  const sockets = new Set(
    readdirSync(dir).map((name) => {
      try {
        return readlinkSync(dir + name)
      } catch {
        return null
      }
    }),
  )
  const listeners = ['tcp', 'tcp6'].flatMap((file) =>
    readFileSync('/proc/net/' + file, 'utf8')
      .trim()
      .split('\n')
      .map((row) => row.trim().split(/\s+/))
      .filter((cols) => cols[3] === '0A' && sockets.has('socket:[' + cols[9] + ']')),
  )
  if (!listeners.length) return false
  assert.deepEqual(
    listeners.map((row) => row[1]),
    ['0100007F:' + port.toString(16).padStart(4, '0').toUpperCase()],
  )
  return true
}

let stopped = false
let interrupt
export const signal = new Promise((resolve) => {
  interrupt = resolve
})
for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.on(name, () => {
    stopped = true
    interrupt()
  })

export async function supervised(cwd, args, env, stdio, work) {
  assert.ok(!stopped)
  const child = spawn(process.execPath, args, { cwd, env, stdio, detached: true })
  const done = once(child, 'exit')
  const exited = done.then(([code]) => {
    assert.ok(!work && code === 0, 'subprocess exited: ' + code)
  })
  try {
    await Promise.race([exited, signal, ...(work ? [work(child.pid)] : [])])
    if (stopped && !['serve', 'serve-ui'].includes(process.argv[2])) throw Error('interrupted')
  } finally {
    if (child.pid && child.exitCode === null && !child.signalCode) {
      process.kill(-child.pid, 'SIGTERM')
      const kill = setTimeout(() => {
        if (child.exitCode === null && !child.signalCode) process.kill(-child.pid, 'SIGKILL')
      }, 3000)
      await done
      clearTimeout(kill)
    }
  }
}

export async function serve(cwd, env, stdio, work) {
  await vacant(host)
  const guard = import.meta.dirname + '/network.mjs'
  await supervised(
    cwd,
    ['--import', guard, 'server.js'],
    {
      ...base,
      SUPABASE_SERVICE_ROLE_KEY: 'ci-unused-foundation-e2e',
      ...env,
      HOSTNAME: host,
      PORT: String(port),
    },
    stdio,
    async (pid) => {
      for (let n = 0; n < 300; n++) {
        if (owns(pid)) {
          const res = await fetch(site + '/api/live', { signal: AbortSignal.timeout(10000) })
          assert.deepEqual(await res.json(), { status: 'live' })
          assert.ok(owns(pid))
          console.log('live + socket owner OK', host, port)
          return work(pid)
        }
        await delay(100)
      }
      throw Error('socket timeout')
    },
  )
}
