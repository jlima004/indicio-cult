// Only accepts the local CLI status on stdin. Never print credentials or follow redirects.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

const {
  API_URL: api,
  ANON_KEY: key,
  INBUCKET_URL: mail,
  MAILPIT_URL: mailpit,
} = JSON.parse(readFileSync(0, 'utf8'))
const capture = mailpit ?? mail
assert(api === 'http://127.0.0.1:58321' && capture === 'http://127.0.0.1:58324' && key)
async function post(path, body, token = key) {
  const r = await fetch(api + path, {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
  })
  assert(r.ok)
  const text = await r.text()
  return text ? JSON.parse(text) : null
}
async function mailbox(path) {
  const r = await fetch(capture + '/api/v1/' + path, { redirect: 'error' })
  assert(r.ok)
  return r.json()
}
async function create(letter) {
  const input = { email: letter + '-' + randomUUID() + '@example.invalid', password: randomUUID() }
  const signup = await post('/auth/v1/signup', input)
  assert(!signup.access_token && !signup.email_confirmed_at)
  const list = await mailbox('messages')
  const message = list.messages.find((m) => m.To[0].Address === input.email)
  const { HTML } = await mailbox('message/' + message.ID)
  const url = new URL(HTML.match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'))
  assert(
    url.origin === api &&
      url.pathname === '/auth/v1/verify' &&
      url.searchParams.get('type') === 'signup',
  )
  const confirmation = await fetch(url, { redirect: 'manual' })
  assert(confirmation.status === 302 || confirmation.status === 303)
  const login = () => post('/auth/v1/token?grant_type=password', input)
  const session = await login()
  assert(session.user.email_confirmed_at)
  return { session, login }
}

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
