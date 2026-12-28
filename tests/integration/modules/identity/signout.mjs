// Run after prepare-web, with the isolated server and the same CLI status on stdin.
import assert from 'node:assert/strict'
import pg from 'pg'
import { DB_URL, api, key, post, create } from './stack.mjs'

const target = new URL(DB_URL)
assert(process.env.IDENTITY_DISPOSABLE === '1')
assert(target.host === '127.0.0.1:58322' && target.pathname === '/postgres' && !target.search)
const db = new pg.Client({ connectionString: DB_URL, statement_timeout: 5000 })
const site = 'http://127.0.0.1:3000'
const claims = (s) => JSON.parse(Buffer.from(s.access_token.split('.')[1], 'base64url'))
async function command(s, data) {
  const value =
    'base64-' +
    Buffer.from(JSON.stringify({ ...s, expires_at: claims(s).exp })).toString('base64url')
  const response = await fetch(site + '/entrar/sessao', {
    method: 'POST',
    headers: {
      origin: site,
      'content-type': 'application/json',
      'x-identity': '1',
      cookie: 'sb-127-auth-token=' + value,
    },
    body: JSON.stringify(data),
    redirect: 'error',
  })
  assert(response.headers.get('cache-control')?.includes('no-store'))
  return response.json()
}
async function access(s, active) {
  const { session_id, sub, exp } = claims(s)
  assert(exp > Date.now() / 1000)
  const row = await db.query('select 1 from auth.sessions where id=$1 and user_id=$2', [
    session_id,
    sub,
  ])
  assert(row.rowCount === (active ? 1 : 0))
  for (const name of ['situation', 'profile', 'complete', 'session']) {
    const data = await post(
      '/rest/v1/rpc/identity_' + name,
      name === 'complete' ? { p_version: 'teste-c02-v1', p_name: 'Outro', p_accepted: true } : {},
      s.access_token,
    )
    assert(active ? data !== null : data === null)
    if (active && name === 'complete') assert(data === 'unchanged')
    if (active && name === 'session') assert(data.sessionId === session_id && data.subject === sub)
  }
}
async function snapshot() {
  return (
    await db.query(
      'select p.*,a.terms_version,a.accepted_at from identity_private.profiles p full join identity_private.terms_acceptances a using(user_id) order by p.user_id,a.terms_version',
    )
  ).rows
}
async function run() {
  await db.connect()
  const a = await create('s01')
  const b = await create('s02')
  for (const user of [a, b]) {
    assert((await command(user.session, { action: 'prepareLogout' })).state === 'denied')
    assert(
      (await post(
        '/rest/v1/rpc/identity_complete',
        { p_version: 'teste-c02-v1', p_name: 'Teste', p_accepted: true },
        user.session.access_token,
      )) === 'created',
    )
    assert((await command(user.confirmed, { action: 'prepareLogout' })).state === 'denied')
  }
  const before = await snapshot()
  for (const global of [false, true]) {
    const sessions = global
      ? [await a.login(), await a.login(), await b.login()]
      : [a.session, await a.login(), b.session]
    const [current, other] = sessions
    assert(claims(current).session_id !== claims(other).session_id)
    for (const s of sessions) await access(s, true)
    const { proof } = await command(current, { action: 'prepareLogout' })
    assert(proof)
    const confirmation = { action: 'logoutAll', confirmed: true, proof }
    const result = await command(current, global ? confirmation : { action: 'logout' })
    assert(result.state === (global ? 'allRevoked' : 'revoked'))
    const fresh = await a.login()
    assert((await command(current, confirmation)).state === 'denied')
    await access(fresh, true)
    for (const [i, s] of sessions.entries()) {
      const alive = i === 2 || (!global && i === 1)
      await access(s, alive)
      const response = await fetch(api + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresh_token }),
        redirect: 'error',
      })
      assert(response.status === (alive ? 200 : 400))
      const data = await response.json()
      if (alive) await access(data, true)
      else assert(!data.access_token)
    }
    assert(JSON.stringify(before) === JSON.stringify(await snapshot()))
    console.log(global ? 'S02 S03 S05 global OK' : 'S01 S03 S05 local OK')
  }
}
try {
  await run()
} catch (error) {
  console.error('Signout failed', error.stack?.match(/(?:stack|signout).mjs:\d+/g))
  process.exitCode = 1
} finally {
  await db.end()
}
