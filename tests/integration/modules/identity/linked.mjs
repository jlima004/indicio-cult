// Run only after checking the dedicated disposable CLI project and its loopback bridges.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { create, DB_URL, post } from './stack.mjs'
import { surface } from './controls.mjs'

const target = new URL(DB_URL)
assert(
  process.env.IDENTITY_DISPOSABLE === '1' &&
    target.protocol === 'postgresql:' &&
    target.host === '127.0.0.1:58322' &&
    target.username === 'postgres' &&
    target.pathname === '/postgres' &&
    !target.search &&
    !target.hash,
)
const db = new pg.Client({ connectionString: DB_URL, statement_timeout: 5000 })
const rows = async (sql, args) => (await db.query(sql, args)).rows
const scalar = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
const form = { p_version: 'teste-c02-v1', p_name: 'A', p_accepted: true }
const rpc = (s, name, body = {}) => post('/rest/v1/rpc/identity_' + name, body, s.access_token)
const claims = (s) => JSON.parse(Buffer.from(s.access_token.split('.')[1], 'base64url'))
async function positive(s, name) {
  const token = claims(s)
  assert(token.exp > Date.now() / 1000 && token.amr[0].method === 'password')
  assert((await rpc(s, 'situation')).eligible)
  assert((await rpc(s, 'profile')) === name)
  assert((await rpc(s, 'complete', form)) === 'unchanged')
  const session = await rpc(s, 'session')
  assert(session.subject === token.sub && session.sessionId === token.session_id)
}
async function snapshot() {
  return rows(`select
 (select jsonb_agg(p order by user_id) from identity_private.profiles p) profiles,
 (select jsonb_agg(t order by user_id,terms_version) from identity_private.terms_acceptances t) terms,
 (select jsonb_agg(i order by id) from auth.identities i) identities,
 (select jsonb_agg(m order by id) from auth.mfa_amr_claims m) methods,
 (select jsonb_agg(pg_get_functiondef(oid) order by oid) from pg_proc where pronamespace='identity_private'::regnamespace) functions,
 (select jsonb_agg(p order by policyname) from pg_policies p where schemaname='identity_private') policies`)
}
async function as(token, role, fn) {
  await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(token)])
  await db.query('set local role ' + role)
  assert((await scalar('select current_user')) === role)
  await fn()
  await db.query('reset role')
}
async function visibility(token, allowed) {
  await as(token, 'identity_executor', async () => {
    for (const table of ['profiles', 'terms_acceptances']) {
      const visible = await rows('select user_id from identity_private.' + table)
      assert(visible.length === Number(allowed) && visible.every((r) => r.user_id === token.sub))
    }
  })
}
async function run() {
  await db.connect()
  assert((await scalar('select count(*)::int from auth.users')) === 0)
  const { session: a } = await create('a'),
    { session: b } = await create('b')
  const A = claims(a),
    B = claims(b)
  assert(A.sub !== B.sub)
  await surface(db, a)
  for (const [s, name] of [
    [a, 'A'],
    [b, 'B'],
  ]) {
    assert((await rpc(s, 'complete', { ...form, p_name: name })) === 'created')
    await positive(s, name)
  }
  const original = await snapshot()
  const complete = "select public.identity_complete('teste-c02-v1',true,'A')"
  for (const mode of [
    'linked',
    'incomplete-proof',
    'only-google',
    'oauth',
    'claims-only',
    'database-only',
    'unaccepted',
  ]) {
    await db.query('begin')
    try {
      await visibility(A, true)
      await visibility(B, true)
      if (mode === 'unaccepted') {
        await db.query(
          "update identity_private.terms_acceptances set terms_version='old' where user_id=$1",
          [A.sub],
        )
        await db.query('savepoint valid_write')
        await as(A, 'authenticated', async () => assert((await scalar(complete)) === 'accepted'))
        await db.query('rollback to valid_write')
      }
      const only = mode === 'only-google' || mode === 'oauth'
      const link = mode !== 'claims-only' && mode !== 'database-only'
      if (only)
        await db.query("delete from auth.identities where user_id=$1 and provider='email'", [A.sub])
      if (link) {
        const sub = randomUUID()
        await db.query(
          "insert into auth.identities(provider_id,user_id,identity_data,provider) values ($1,$2,$3,'google')",
          [
            sub,
            A.sub,
            JSON.stringify({
              sub,
              email: A.email,
              iss: 'https://accounts.google.com',
              ...(mode === 'incomplete-proof' ? {} : { email_verified: true }),
            }),
          ],
        )
      }
      assert(
        (await scalar('select count(*)::int from auth.identities where user_id=$1', [A.sub])) ===
          (link && !only ? 2 : 1),
      )
      if (mode === 'oauth' || mode === 'database-only')
        assert(
          (
            await db.query(
              "update auth.mfa_amr_claims set authentication_method='oauth' where session_id=$1",
              [A.session_id],
            )
          ).rowCount === 1,
        )
      const token =
        mode === 'oauth' || mode === 'claims-only' ? { ...A, amr: [{ method: 'oauth' }] } : A
      const before = await snapshot()
      await as(token, 'authenticated', async () => {
        for (const query of [
          'select public.identity_situation()',
          'select public.identity_profile()',
          complete,
          'select public.identity_session()',
        ])
          assert((await scalar(query)) === null)
      })
      await visibility(token, false)
      await visibility(B, true)
      await as(B, 'authenticated', async () =>
        assert((await scalar('select public.identity_profile()')) === 'B'),
      )
      assert.deepEqual(await snapshot(), before)
    } finally {
      await db.query('rollback')
      assert(await scalar('select current_user=session_user'))
      assert.deepEqual(await snapshot(), original)
      await positive(a, 'A')
      await positive(b, 'B')
    }
    console.log('T05 T10 rollback and password controls', mode)
  }
}
try {
  await run()
} catch (error) {
  console.error(
    'linked failed',
    error.stack?.match(/(?:linked|stack|controls).mjs:\d+/g),
    /^[0-9A-Z]{5}$/.test(error.code) ? error.code : '',
  )
  process.exitCode = 1
} finally {
  await db.end()
}
