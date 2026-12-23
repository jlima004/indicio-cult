// Disposable loopback stack only. The supervisor feeds local CLI status through stdin.
// No personal credentials, headers or database handles are passed to the worker.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { localAttempts, attemptKey } from '../../../../src/modules/identity/server/attempts.ts'

const api = 'http://127.0.0.1:58321'
const mail = 'http://127.0.0.1:58324'
const connection = {
  host: '127.0.0.1',
  port: 58322,
  database: 'postgres',
  ssl: false,
  connectionTimeoutMillis: 3000,
}
const key = () => randomBytes(32)
const scalar = async (c, text, values = []) =>
  (await c.query({ text, values, rowMode: 'array' })).rows[0][0]

async function worker() {
  const [{ settings, input }] = await once(process, 'message')
  let calls = 0
  const original = globalThis.fetch
  globalThis.fetch = (...args) => {
    calls++
    return original(...args)
  }
  const gate = localAttempts({
    ...settings,
    incident() {
      throw new Error('worker incident')
    },
  })
  process.send('ready')
  await once(process, 'message')
  const result = await gate.attempt(input, 'fixture-' + randomUUID())
  await gate.close()
  process.send({ calls, state: result.state })
  process.disconnect()
}
function replica(settings, input) {
  const child = fork(new URL(import.meta.url), ['worker'], {
    env: {},
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    timeout: 20000,
  })
  const next = () =>
    Promise.race([
      once(child, 'message').then(([v]) => v),
      once(child, 'exit').then(() => {
        throw new Error('worker exited')
      }),
    ])
  const ready = next()
  child.send({ settings, input })
  return {
    ready,
    run() {
      const result = next()
      child.send('go')
      return result
    },
  }
}

// Only disposable fixtures. Freeze both SQL routines at the same transaction instant.
// Roll back the definitions, grants and rows even on failure. No clock argument in production.
async function boundaries(db) {
  await db.query('begin')
  try {
    await db.query('grant create on schema identity_limit to identity_limit_executor')
    // Keep the owner role for the frozen calls too. ROLLBACK restores the migrator.
    await db.query('set local role identity_limit_executor')
    for (const signature of ['reserve(text,bytea,bytea)', 'finish(text,bytea,uuid,text)']) {
      const definition = await scalar(db, 'select pg_get_functiondef($1::regprocedure)', [
        'identity_limit.' + signature,
      ])
      assert(definition.includes('clock_timestamp()'))
      await db.query(definition.replaceAll('clock_timestamp()', 'transaction_timestamp()'))
    }
    const origin = key()
    for (const offset of [-1, 0, 1]) {
      const id = key()
      await db.query(
        `insert into identity_limit.buckets(purpose,dimension,digest,attempts,started,expires)
        values('login','address',$1,4,now()-interval '15 minutes' + $2 * interval '1 millisecond',now()+interval '1 minute')`,
        [id, offset],
      )
      const ticket = await scalar(db, "select identity_limit.reserve('login',$1,$2)", [origin, id])
      assert(ticket)
      assert(
        await scalar(db, "select identity_limit.finish('login',$1,$2,'invalid')", [id, ticket]),
      )
      assert.equal(
        await scalar(db, 'select attempts from identity_limit.buckets where digest=$1', [id]),
        offset > 0 ? 5 : 1,
      )
      if (offset > 0) {
        await db.query(
          "update identity_limit.buckets set started=now()-interval '16 min',blocked_until=now()+interval '1 millisecond' where digest=$1",
          [id],
        )
        assert.equal(
          await scalar(db, "select identity_limit.reserve('login',$1,$2)", [origin, id]),
          null,
        )
        await db.query('update identity_limit.buckets set blocked_until=now() where digest=$1', [
          id,
        ])
        assert(await scalar(db, "select identity_limit.reserve('login',$1,$2)", [origin, id]))
      }
    }
  } finally {
    await db.query('rollback')
  }
  console.log('T06 window -1/0/+1ms and exclusive suspension end OK')
}

async function progression(db, client) {
  const reserve = (source, address, purpose = 'login') =>
    scalar(client, 'select identity_limit.reserve($1,$2,$3)', [purpose, source, address])
  const finish = (address, ticket, result = 'invalid', purpose = 'login') =>
    scalar(client, 'select identity_limit.finish($1,$2,$3,$4)', [purpose, address, ticket, result])
  const origin = key(),
    address = key()
  const bucket = async (digest, dimension = 'address') =>
    (
      await db.query(
        "select * from identity_limit.buckets where digest=$1 and dimension=$2 and purpose='login'",
        [digest, dimension],
      )
    ).rows[0]
  const expire = (digest) =>
    db.query('update identity_limit.buckets set blocked_until=clock_timestamp() where digest=$1', [
      digest,
    ])
  for (let i = 1; i <= 7; i++) {
    const ticket = await reserve(origin, address)
    assert(ticket)
    assert.equal(await reserve(key(), address), null)
    assert(await finish(address, ticket))
    assert.equal(await finish(address, ticket), false)
    const row = await bucket(address)
    assert.equal(row.attempts, i)
    if (i < 5) {
      assert.equal(row.blocked_until, null)
      continue
    }
    const remaining = row.blocked_until - (await scalar(db, 'select clock_timestamp()'))
    const expected = [60000, 300000, 900000][i - 5]
    assert(remaining <= expected + 1 && remaining > expected - 3000)
    assert.equal(await reserve(origin, address), null)
    assert.equal(+(await bucket(address)).blocked_until, +row.blocked_until)
    if (i < 7) await expire(address)
  }
  assert.equal((await bucket(origin, 'origin')).attempts, 7)
  await db.query(
    "update identity_limit.buckets set started=clock_timestamp()-interval '16 min' where digest=$1",
    [address],
  )
  assert.equal(await reserve(origin, address), null)
  await expire(address)
  assert(await finish(address, await reserve(origin, address)))
  assert.equal((await bucket(address)).attempts, 1)
  const old = await reserve(origin, address)
  await db.query(
    'update identity_limit.buckets set lease_until=clock_timestamp() where digest=$1',
    [address],
  )
  assert.equal(await finish(address, old), false)
  const fresh = await reserve(origin, address)
  assert(fresh && fresh !== old)
  assert.equal(await finish(address, old), false)
  assert(await finish(address, fresh, 'uncertain'))
  assert.equal((await bucket(address)).attempts, 1)
  assert(await finish(address, await reserve(origin, address), 'success'))
  assert.equal((await bucket(address)).attempts, 0)
  assert.equal((await bucket(origin, 'origin')).attempts, 11)
  for (const [purpose, cap] of [
    ['login', 30],
    ['signup', 5],
  ]) {
    const source = key()
    for (let i = 0; i < cap; i++) {
      const id = key()
      assert(await finish(id, await reserve(source, id, purpose), 'uncertain', purpose))
      if (purpose === 'signup') assert.equal(await reserve(key(), id, purpose), null)
    }
    assert.equal(await reserve(source, key(), purpose), null)
    await db.query('update identity_limit.buckets set expires=clock_timestamp() where digest=$1', [
      source,
    ])
    assert(await reserve(source, key(), purpose))
  }
  assert.equal(await bucket(address), undefined)
  console.log('T06 windows, budgets, concurrency guard, cleanup, duplicate and stale completion OK')
}

async function mailbox(email) {
  const get = async (path) => {
    const r = await fetch(mail + '/api/v1/' + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    })
    assert(r.ok)
    return r.json()
  }
  for (let i = 0; i < 20; i++) {
    const matches = (await get('messages')).messages.filter((m) => m.To[0].Address === email)
    if (matches.length) {
      assert.equal(matches.length, 1)
      const { HTML } = await get('message/' + matches[0].ID)
      const link = new URL(HTML.match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'))
      assert(
        link.origin === api &&
          ['/verify', '/auth/v1/verify'].includes(link.pathname) &&
          link.searchParams.get('type') === 'signup',
      )
      const result = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
      assert([302, 303].includes(result.status))
      assert(new URL(result.headers.get('location')).origin === 'http://127.0.0.1:3000')
      return
    }
    await delay(100)
  }
  throw new Error('capture unavailable')
}

// The pool runs on a different connection. Each ACL change must be committed
// before checking the effective permission as the disposable application login.
async function setFinishAccess(db, enabled) {
  await db.query('begin')
  try {
    await db.query('set local role identity_limit_executor')
    await db.query(
      enabled
        ? 'grant execute on function identity_limit.finish(text,bytea,uuid,text) to identity_limit_client'
        : 'revoke execute on function identity_limit.finish(text,bytea,uuid,text) from identity_limit_client',
    )
    await db.query('commit')
  } catch (error) {
    await db.query('rollback')
    throw error
  }
}

async function authProof(db, client, settings) {
  const incidents = []
  const gate = localAttempts({ ...settings, incident: (e) => incidents.push(e) })
  const original = globalThis.fetch
  let calls = 0
  const input = {
    action: 'login',
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
  }
  const digest = attemptKey(settings.hmacKey, 'login', 'address', input.email)
  const count = () =>
    scalar(db, 'select attempts from identity_limit.buckets where digest=$1', [digest])
  const negative = async (attempt) => {
    const start = performance.now()
    assert.deepEqual(await gate.attempt(attempt), { state: 'denied' })
    return Math.round(performance.now() - start)
  }
  try {
    globalThis.fetch = (...args) => {
      calls++
      return original(...args)
    }
    for (let i = 0; i < 2; i++)
      assert.deepEqual(await gate.attempt({ ...input, action: 'signup' }), { state: 'requested' })
    assert.equal(calls, 1)
    const pending = await negative(input)
    await mailbox(input.email)
    const missing = { ...input, email: randomUUID() + '@example.invalid' }
    const unknown = await negative(missing)
    assert.equal(
      await scalar(db, 'select attempts from identity_limit.buckets where digest=$1', [
        attemptKey(settings.hmacKey, 'login', 'address', missing.email),
      ]),
      1,
    )
    const wrong = { ...input, password: randomUUID() }
    const incorrect = await negative(wrong)
    console.log('Neutral responses in ms (pending, unknown, wrong)', pending, unknown, incorrect)
    assert.equal(await count(), 1)
    assert.equal((await gate.attempt(input)).state, 'authenticated')
    assert.equal(await count(), 0)
    const sessions = () => scalar(db, 'select array_agg(id order by id)::text from auth.sessions')
    const before = await sessions()
    const canFinish = () =>
      scalar(
        client,
        "select has_function_privilege(current_user, 'identity_limit.finish(text,bytea,uuid,text)', 'EXECUTE')",
      )
    assert.equal(await canFinish(), true)
    let revoked = false
    // Fail only the final write after a successful Auth response. Guard the existing sessions.
    globalThis.fetch = async (...args) => {
      const result = await original(...args)
      if (args[0].endsWith('grant_type=password')) {
        assert(result.ok)
        await setFinishAccess(db, false)
        revoked = true
      }
      return result
    }
    try {
      assert.deepEqual(await gate.attempt(input), { state: 'unavailable' })
      assert(revoked)
      assert.equal(await canFinish(), false)
      await assert.rejects(
        client.query("select identity_limit.finish('login', $1, $2, 'uncertain')", [
          key(),
          randomUUID(),
        ]),
        { code: '42501' },
      )
      assert((await sessions()) === before)
      assert.deepEqual(incidents, ['database_unavailable'])
    } finally {
      await setFinishAccess(db, true)
      assert.equal(await canFinish(), true)
    }
    globalThis.fetch = original
    await db.query(
      'update identity_limit.buckets set lease_until=clock_timestamp() where digest=$1',
      [digest],
    )
    for (let i = 0; i < 4; i++) await negative(wrong)
    assert.equal(await count(), 4)
    const children = [replica(settings, wrong), replica(settings, wrong)]
    await Promise.all(children.map((c) => c.ready))
    const results = await Promise.all(children.map((c) => c.run()))
    assert(results.every((r) => r.state === 'denied'))
    assert.equal(results[0].calls + results[1].calls, 1)
    assert.equal(await count(), 5)
    const restart = replica(settings, input)
    await restart.ready
    assert.deepEqual(await restart.run(), { calls: 0, state: 'denied' })
    // Independent control for H-I02. The same local fixture can still use the provider directly.
    const cli = settings.gateway.kind === 'cli'
    const headers = { 'content-type': 'application/json' }
    if (cli) headers.apikey = settings.gateway.anonKey
    const direct = await original(api + (cli ? '/auth/v1' : '') + '/token?grant_type=password', {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ email: input.email, password: input.password }),
    })
    assert(direct.ok)
    assert((await direct.json()).access_token)
    assert.equal(await count(), 5)
    console.log(
      'Auth local, Mailpit, loss of finalize privilege, replicas and restart OK. Direct Auth outside gate.',
    )
  } finally {
    globalThis.fetch = original
    await gate.close()
  }
}

async function run() {
  const status = JSON.parse(readFileSync(0, 'utf8'))
  const target = new URL(status.DB_URL)
  assert(
    target.protocol === 'postgresql:' &&
      target.hostname === connection.host &&
      target.port === '58322' &&
      target.pathname === '/postgres' &&
      !target.search &&
      !target.hash &&
      target.username === 'postgres' &&
      target.password,
  )
  assert(status.API_URL === api && (status.MAILPIT_URL ?? status.INBUCKET_URL) === mail)
  const standalone = process.argv[2] === 'standalone'
  assert(standalone || status.ANON_KEY)
  const db = new pg.Client({
    ...connection,
    user: 'postgres',
    password: decodeURIComponent(target.password),
  })
  const databasePassword = key().toString('hex')
  const client = new pg.Client({
    ...connection,
    user: 'identity_limit_test',
    password: databasePassword,
  })
  await db.connect()
  try {
    assert.equal(await scalar(db, 'select count(*)::int from auth.users'), 0)
    assert.equal(await scalar(db, 'select count(*)::int from identity_limit.buckets'), 0)
    assert(
      await scalar(
        db,
        "select relrowsecurity from pg_class where oid='identity_limit.buckets'::regclass",
      ),
    )
    assert.equal(
      await scalar(
        db,
        "select count(*)::int from pg_publication_tables where schemaname='identity_limit'",
      ),
      0,
    )
    for (const role of ['anon', 'authenticated', 'service_role']) {
      assert.equal(
        await scalar(db, "select has_schema_privilege($1,'identity_limit','usage')", [role]),
        false,
      )
      assert.equal(
        await scalar(
          db,
          "select bool_or(has_function_privilege($1,oid,'execute')) from pg_proc where pronamespace='identity_limit'::regnamespace",
          [role],
        ),
        false,
      )
    }
    assert.equal(
      await scalar(
        db,
        "select bool_or(rolsuper or rolbypassrls or rolcanlogin or rolcreaterole or has_schema_privilege(oid,'identity_limit','create')) from pg_roles where rolname in ('identity_limit_client','identity_limit_executor')",
      ),
      false,
    )
    // Random hex only. The role exists solely for this disposable database.
    await db.query(
      `create role identity_limit_test login password '${databasePassword}' in role identity_limit_client`,
    )
    await client.connect()
    for (const table of ['identity_limit.buckets', 'auth.users', 'identity_private.profiles']) {
      await assert.rejects(client.query('select 1 from ' + table + ' limit 0'), { code: '42501' })
    }
    await boundaries(db)
    await progression(db, client)
    await authProof(db, client, {
      databasePassword,
      hmacKey: key(),
      gateway: standalone ? { kind: 'standalone' } : { kind: 'cli', anonKey: status.ANON_KEY },
    })
  } finally {
    await client.end()
    await db.end()
  }
}

;(process.argv[2] === 'worker' ? worker() : run()).catch((e) => {
  console.error(
    'T06 failed',
    e.stack?.match(/attempts\.[mt]js:\d+/g) ?? [],
    /^[0-9A-Z]{5}$/.test(e.code) ? e.code : '',
  )
  process.exit(1)
})
