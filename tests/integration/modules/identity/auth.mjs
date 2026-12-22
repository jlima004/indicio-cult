import assert from 'node:assert/strict'
import { api, key, post, create } from './stack.mjs'
async function run() {
  const { session: a, login } = await create('a')
  const a2 = await login()
  const { session: b } = await create('b')
  console.log('Auth confirmed A/A2/B')
  const refreshed = await post('/auth/v1/token?grant_type=refresh_token', {
    refresh_token: a2.refresh_token,
  })
  const sessionId = (s) =>
    JSON.parse(Buffer.from(s.access_token.split('.')[1], 'base64url')).session_id
  assert(sessionId(a) && sessionId(a) !== sessionId(a2) && sessionId(a2) === sessionId(refreshed))
  for (const s of [a, a2, b, refreshed]) {
    const result = await post('/rest/v1/rpc/identity_situation', {}, s.access_token)
    assert.equal(result, null)
    assert.equal(await post('/rest/v1/rpc/identity_profile', {}, s.access_token), null)
    assert.equal(
      await post(
        '/rest/v1/rpc/identity_complete',
        { p_version: 'teste-c02-v1', p_name: 'X', p_accepted: true },
        s.access_token,
      ),
      null,
    )
  }
  await post('/auth/v1/logout?scope=local', {}, refreshed.access_token)
  assert.equal(await post('/rest/v1/rpc/identity_profile', {}, refreshed.access_token), null)
  console.log('Auth T08/T09 refresh, logout, residual JWT denied')
  const gql = await post(
    '/graphql/v1',
    { query: '{ __schema { types { name } } }' },
    a.access_token,
  )
  if (
    gql.errors?.length === 1 &&
    gql.errors[0].message === 'pg_graphql extension is not enabled.' &&
    !gql.data
  ) {
    console.log('GraphQL disabled')
  } else {
    assert(Array.isArray(gql.data?.__schema?.types))
    assert(!gql.data.__schema.types.some(({ name }) => /^(profiles|terms_acceptances)/i.test(name)))
    console.log('GraphQL no private tables')
  }
  for (const schema of ['public', 'identity_private']) {
    const r = await fetch(api + '/rest/v1/profiles', {
      headers: { apikey: key, Authorization: 'Bearer ' + a.access_token, 'Accept-Profile': schema },
      redirect: 'error',
    })
    assert([404, 406].includes(r.status))
  }
}
run().catch((e) => {
  console.error('Auth local failed', e.stack?.match(/auth.mjs:\d+/g))
  process.exitCode = 1
})
