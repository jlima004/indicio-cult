import assert from 'node:assert/strict'
import pg from 'pg'
import { ssr } from './ssr.mjs'
import { surface, simulate, contention } from './controls.mjs'
import { DB_URL, post, create, api, key } from './stack.mjs'
const target = new URL(DB_URL)
assert(
  target.hostname === '127.0.0.1' &&
    target.port === '58322' &&
    target.pathname === '/postgres' &&
    !target.search,
)
const db = new pg.Pool({ connectionString: DB_URL, statement_timeout: 5000 })
const claims = (s) => JSON.parse(Buffer.from(s.access_token.split('.')[1], 'base64url'))
const refresh = (s) =>
  post('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token })
const rpc = (s, name, body = {}) => post('/rest/v1/rpc/identity_' + name, body, s.access_token)
const form = { p_version: 'teste-c02-v1', p_name: 'A', p_accepted: true }
async function denied(s) {
  assert(claims(s).exp > Date.now() / 1000)
  for (const name of ['situation', 'profile', 'complete', 'session'])
    assert((await rpc(s, name, name === 'complete' ? form : {})) === null)
}
async function facts(s) {
  const { session_id, sub, amr } = claims(s)
  const { rows } = await db.query(
    `select s.created_at::text as start,m.authentication_method as method,
 (select count(*)::int from auth.refresh_tokens r where r.session_id=s.id and r.user_id=s.user_id::text and not r.revoked) as active,
 (select count(*)::int from auth.refresh_tokens r where r.session_id=s.id and r.revoked) as revoked
 from auth.sessions s join auth.mfa_amr_claims m on m.session_id=s.id where s.id=$1 and s.user_id=$2`,
    [session_id, sub],
  )
  assert(rows.length === 1 && rows[0].active > 0)
  assert(amr.length === 1 && amr[0].method === rows[0].method)
  console.log('method', rows[0].method, 'active', rows[0].active, 'revoked', rows[0].revoked)
  return rows[0].start
}
async function run() {
  const { session: a, login, confirmed, recover } = await create('a')
  const a2 = await login()
  const { session: b } = await create('b')
  const aid = claims(a).sub,
    bid = claims(b).sub
  await surface(db, a)
  await facts(confirmed)
  await denied(confirmed)
  const start = await facts(a)
  const secondStart = await facts(a2)
  const renewed = await refresh(a)
  assert(claims(a).session_id === claims(renewed).session_id && start === (await facts(renewed)))
  const recovery = await recover()
  await facts(recovery)
  await denied(recovery)
  const renewedRecovery = await refresh(recovery)
  await facts(renewedRecovery)
  await denied(renewedRecovery)
  assert((await rpc(a, 'situation'))?.eligible === false)
  assert((await rpc(a, 'profile')) === null)
  await ssr(a, aid, null, false)
  assert((await rpc(a, 'complete', form)) === 'created')
  assert((await rpc(a, 'complete', form)) === 'unchanged')
  assert((await rpc(b, 'complete', { ...form, p_name: 'B' })) === 'created')
  await Promise.all([
    ssr(a, aid, 'A'),
    ssr(b, bid, 'B'),
    ssr(a, bid, null),
    ssr(renewedRecovery, aid, null, false),
  ])
  console.log('T01 T11 SSR OK')
  await simulate(db, claims(renewed))
  await db.query(
    'revoke execute on function identity_private.password_session() from identity_executor',
  )
  try {
    await ssr(a, aid, null, false)
  } finally {
    await db.query(
      'grant execute on function identity_private.password_session() to identity_executor',
    )
  }

  for (const s of [a, a2, renewed]) {
    assert((await rpc(s, 'profile')) === 'A')
    assert((await rpc(s, 'situation')).eligible)
    assert((await rpc(s, 'complete', form)) === 'unchanged')
    const projection = await rpc(s, 'session')
    assert(
      projection.sessionId === claims(s).session_id &&
        projection.createdAtMs === Date.parse(s === a2 ? secondStart : start),
    )
  }
  await denied(confirmed)
  await denied(recovery)
  await denied(renewedRecovery)
  await post('/auth/v1/logout?scope=local', {}, renewed.access_token)
  await denied(a)
  await denied(renewed)
  assert((await rpc(a2, 'profile')) === 'A')
  const gone = await db.query('select count(*) from auth.sessions where id=$1', [
    claims(a).session_id,
  ])
  assert(gone.rows[0].count === '0')
  await ssr(a, aid, null, false)
  await ssr(a2, aid, 'A')
  await noRefresh(renewed)
  await noRefresh(a)
  assert((await rpc(b, 'profile')) === 'B')
  const a3 = await login()
  assert((await rpc(a3, 'profile')) === 'A')
  await post('/auth/v1/logout?scope=global', {}, a3.access_token)
  for (const s of [a2, a3]) {
    await denied(s)
    await noRefresh(s)
  }
  assert((await rpc(b, 'profile')) === 'B')
  assert((await rpc(await login(), 'profile')) === 'A')
  console.log('T08 local global refresh and relogin OK')
  const c = await create('c')
  await contention(db, claims(c.session).sub, c.session, (s) => rpc(s, 'complete', form))
  assert((await rpc(await c.login(), 'complete', form)) === 'created')
}
async function noRefresh(s) {
  const r = await fetch(api + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: s.refresh_token }),
    redirect: 'error',
  })
  assert(r.status === 400 && !(await r.json()).access_token)
}
try {
  await run()
} catch (e) {
  console.error('failed', e.code, e.stack?.match(/(?:session|stack|controls|ssr).mjs:\d+/g))
  process.exitCode = 1
} finally {
  await db.end()
}
