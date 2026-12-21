import { randomUUID } from 'node:crypto'
// Run once on a dedicated disposable stack after confirming A and B (see C02).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pg from 'pg'

const { DB_URL } = JSON.parse(readFileSync(0, 'utf8'))
const target = new URL(DB_URL)
assert(
  target.hostname === '127.0.0.1' &&
    target.port === '58322' &&
    target.pathname === '/postgres' &&
    !target.search,
)
const pool = new pg.Pool({ connectionString: DB_URL })
const scalar = async (c, sql, params = []) =>
  (await c.query({ text: sql, values: params, rowMode: 'array' })).rows[0]?.[0]
async function as(role, claims, fn, commit = false) {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await scalar(c, "select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)])
    await c.query('set local role ' + role)
    const result = await fn(c)
    if (commit) await c.query('commit')
    return result
  } finally {
    await c.query('rollback')
    c.release()
  }
}

function fixture(sql) {
  return (
    'grant create on schema identity_private to identity_executor; set local role identity_executor; ' +
    sql +
    '; reset role; revoke create on schema identity_private from identity_executor'
  )
}
async function run() {
  const { rows } = await pool.query(
    `select id as sub from auth.users where email ~ '^[ab]-[0-9a-f-]+@example[.]invalid$' order by email`,
  )
  assert.equal(rows.length, 2)
  assert.equal(await scalar(pool, 'select count(*)::int from auth.users'), 2)
  assert.equal(await scalar(pool, 'select count(*)::int from identity_private.profiles'), 0)
  const [a, a2, b] = [rows[0], rows[0], rows[1]].map(({ sub }) => ({
    sub,
    session_id: randomUUID(),
    role: 'authenticated',
    is_anonymous: false,
    exp: Math.floor(Date.now() / 1000) + 3600,
  }))
  const source = await scalar(
    pool,
    "select pg_get_functiondef('identity_private.session_evidence()'::regprocedure)",
  )
  assert(source.includes('where false'))
  assert(source.includes('AS $function$'))
  const definition = source.slice(0, source.indexOf('AS $function$'))
  // Random session IDs exist only in the SQL test, never in a signed Auth token.
  const evidence = (patch = {}) =>
    definition +
    'AS $function$ VALUES ' +
    [a, a2, b]
      .map(({ sub, session_id }) => {
        const facts = {
          start: "now()-interval '1 hour'",
          expiry: 'null::timestamptz',
          active: 'true',
          unblocked: 'true',
          method: "'password'::text",
          proven: 'true',
          sole: 'true',
          ...patch,
        }
        return (
          "('" + sub + "'::uuid,'" + session_id + "'::uuid," + Object.values(facts).join(',') + ')'
        )
      })
      .join(',') +
    ' $function$'
  try {
    await pool.query(fixture(evidence()))
    assert.equal(await scalar(pool, 'select count(*)::int from identity_private.profiles'), 0)
    const user = (who, sql, args, commit) =>
      as('authenticated', who, (c) => scalar(c, sql, args), commit)
    const profile = 'select public.identity_profile()'
    const complete = 'select public.identity_complete($1,$2,$3)'
    const situation = 'select public.identity_situation()'
    const revision = (await user(a, situation)).version
    const attempt = (who, name, accept = true, version = revision) =>
      user(who, complete, [version, accept, name], true)
    assert.equal(await user(a, profile), null)
    for (const name of [null, '', '  ', '\u00a0', 'a\nb', '\tA', 'a'.repeat(101)])
      assert.equal(await attempt(a, name), null)
    for (const accept of [null, false]) assert.equal(await attempt(a, 'A', accept), null)
    assert.equal(await attempt(a, 'A', true, 'old'), 'present_again')
    assert.equal(await scalar(pool, 'select count(*)::int from identity_private.profiles'), 0)
    console.log('T02 invalid inputs')
    for (const sql of [
      'select display_name from identity_private.profiles',
      'select user_id from identity_private.terms_acceptances',
      'select identity_private.subject()',
      'delete from identity_private.profiles',
      'update identity_private.profiles set user_id=gen_random_uuid()',
      'update identity_private.terms_acceptances set accepted_at=now()',
      'insert into identity_private.profiles default values',
    ]) {
      await assert.rejects(user(a, sql), { code: '42501' })
    }
    await assert.rejects(
      as('anon', {}, (c) => scalar(c, profile)),
      { code: '42501' },
    )
    assert.equal(
      await scalar(
        pool,
        `select count(*)::int from pg_publication_tables where schemaname='identity_private'`,
      ),
      0,
    )
    assert.equal(
      await scalar(
        pool,
        `select count(*)::int from pg_views where definition like '%identity_private.%'`,
      ),
      0,
    )
    assert.equal(
      await scalar(
        pool,
        `select rolcanlogin or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb from pg_roles where rolname='identity_executor'`,
      ),
      false,
    )
    console.log('T10 grants and exposure')
    await pool.query(
      'alter table identity_private.terms_acceptances add constraint fail_test check(false)',
    )
    try {
      await assert.rejects(attempt(a, 'A'), { code: '23514' })
    } finally {
      await pool.query('alter table identity_private.terms_acceptances drop constraint fail_test')
    }
    assert.equal(await scalar(pool, 'select count(*)::int from identity_private.profiles'), 0)
    // Hold the exact user lock until the request expires. No client clock in SQL.
    const lock = await pool.connect()
    try {
      await lock.query('begin')
      await scalar(lock, 'select pg_advisory_xact_lock(hashtextextended($1,0))', [a.sub])
      const exp = Math.floor(Date.now() / 1000) + 4
      const waiting = attempt({ ...a, exp }, 'X')
      try {
        while (
          !(await scalar(
            lock,
            "select exists(select from pg_locks where locktype='advisory' and not granted)",
          ))
        ) {
          assert(Date.now() < exp * 1000)
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
        await scalar(
          lock,
          'select pg_sleep(greatest(0,$1-extract(epoch from clock_timestamp())))',
          [exp],
        )
      } finally {
        await lock.query('rollback')
      }
      assert.equal(await waiting, null)
    } finally {
      await lock.query('rollback')
      lock.release()
    }
    const name = 'Á  ' + 'ç'.repeat(97)
    const results = await Promise.all([attempt(a, ' ' + name + ' '), attempt(a2, 'B')])
    assert.deepEqual(results.slice().sort(), ['created', 'unchanged'])
    const original = results[0] === 'created' ? name : 'B'
    assert.equal(await user(a, profile), original)
    const snapshot = () =>
      scalar(
        pool,
        `select jsonb_agg(to_jsonb(p)||to_jsonb(t)) from identity_private.profiles p join identity_private.terms_acceptances t using(user_id)`,
      )
    const before = await snapshot()
    assert.equal(before.length, 1)
    assert.equal(await attempt(a2, 'Outra'), 'unchanged')
    assert.deepEqual(await snapshot(), before)
    assert.equal(await user(b, profile), null)
    assert.equal(await attempt(b, results[0] === 'created' ? 'B' : name), 'created')
    assert.equal(await user(b, profile), results[0] === 'created' ? 'B' : name)
    assert.equal(await user(a, 'select identity_private.profile()'), original)
    console.log('T02 rollback, concurrency and replay')
    await as('identity_executor', a, async (c) => {
      for (const table of ['profiles', 'terms_acceptances']) {
        assert.equal(
          await scalar(c, 'select count(user_id)::int from identity_private.' + table),
          1,
        )
        assert.equal(
          await scalar(
            c,
            'select count(user_id)::int from identity_private.' + table + ' where user_id=$1',
            [b.sub],
          ),
          0,
        )
      }
    })
    await assert.rejects(
      as('identity_executor', a, (c) =>
        scalar(c, "insert into identity_private.profiles(user_id,display_name) values ($1,'X')", [
          b.sub,
        ]),
      ),
      { code: '42501' },
    )
    for (const patch of [
      { sub: b.sub },
      { session_id: null },
      { exp: 1 },
      { is_anonymous: true },
    ]) {
      assert.equal(await user({ ...a, ...patch }, profile), null)
      assert.equal(await attempt({ ...a, ...patch }, 'X'), null)
    }
    await assert.rejects(
      as('identity_executor', a, (c) =>
        scalar(
          c,
          "insert into identity_private.terms_acceptances(user_id,terms_version) values ($1,'old')",
          [a.sub],
        ),
      ),
      { code: '42501' },
    )
    const collision = {
      ...b,
      email: 'same@example.invalid',
      user_metadata: { user_id: a.sub, eligible: true },
    }
    assert.equal(await user(collision, profile), results[0] === 'created' ? 'B' : name)
    assert.equal(await user({ ...collision, sub: a.sub }, profile), null)
    console.log('T10 executor RLS')
    const c = await pool.connect()
    try {
      await c.query('begin')
      await scalar(c, "select set_config('request.jwt.claims',$1,true)", [JSON.stringify(a)])
      const terms = await scalar(
        c,
        "select pg_get_functiondef('identity_private.terms()'::regprocedure)",
      )
      await c.query(
        fixture(terms.replace('teste-c02-v1', 'teste-c02-v2').replace('teste v1', 'teste v2')),
      )
      await c.query('set local role authenticated')
      assert.equal(await scalar(c, profile), null)
      assert.equal((await scalar(c, situation)).eligible, false)
      assert.equal(await scalar(c, complete, [revision, true, 'X']), 'present_again')
      assert.equal(await scalar(c, complete, ['teste-c02-v2', true, null]), 'accepted')
      assert.equal(await scalar(c, profile), original)
      await c.query('reset role')
      assert.equal(
        await scalar(
          c,
          'select count(*)::int from identity_private.terms_acceptances where user_id=$1',
          [a.sub],
        ),
        2,
      )
      assert.equal(
        await scalar(
          c,
          'select completed_at::text from identity_private.profiles where user_id=$1',
          [a.sub],
        ),
        await scalar(
          pool,
          'select completed_at::text from identity_private.profiles where user_id=$1',
          [a.sub],
        ),
      )
      console.log('T02 reacceptance')
    } finally {
      await c.query('rollback')
      c.release()
    }
    const shadow = await pool.connect()
    try {
      await shadow.query('begin')
      await scalar(shadow, "select set_config('request.jwt.claims',$1,true)", [JSON.stringify(a)])
      for (const patch of [
        { method: "'google'::text" },
        { proven: 'false' },
        { sole: 'false' },
        { method: "'recovery'::text" },
        { method: 'null::text' },
        { active: 'false' },
        { unblocked: 'false' },
        { expiry: 'now()' },
        { start: 'null::timestamptz' },
        { start: "now()+interval '1 hour'" },
        { start: "now()-interval '720 hours'" },
        { start: "now()-interval '721 hours'" },
      ]) {
        await shadow.query(fixture(evidence(patch)))
        await shadow.query('set local role authenticated')
        assert.equal(await scalar(shadow, profile), null)
        assert.equal(await scalar(shadow, complete, [revision, true, 'X']), null)
        await shadow.query('reset role')
      }
      await shadow.query(fixture(evidence({ start: "now()-interval '719 hours'" })))
      await shadow.query('set local role authenticated')
      assert.equal(await scalar(shadow, profile), original)
      console.log('T05 T08 T09 fixtures')
    } finally {
      await shadow.query('rollback')
      shadow.release()
    }
  } finally {
    await pool.query(fixture(source))
  }
  assert.equal(
    await as('authenticated', a, (c) => scalar(c, 'select public.identity_profile()')),
    null,
  )
}
try {
  await run()
} catch (error) {
  console.error('Failed', error.code, error.stack?.match(/local.mjs:\d+/g))
  process.exitCode = 1
} finally {
  await pool.end()
}
