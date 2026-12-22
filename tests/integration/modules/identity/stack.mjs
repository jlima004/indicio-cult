// Only accepts the local CLI status on stdin. Never print credentials or follow redirects.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

const {
  DB_URL,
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
    signal: AbortSignal.timeout(15000),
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
async function verify(input, type) {
  const list = await mailbox('messages')
  const message = list.messages.find((m) => m.To[0].Address === input.email)
  const { HTML } = await mailbox('message/' + message.ID)
  const url = new URL(HTML.match(/href="([^"]*verify[^"]*)"/)[1].replaceAll('&amp;', '&'))
  assert(
    url.origin === api &&
      url.pathname === '/auth/v1/verify' &&
      url.searchParams.get('type') === type,
  )
  const confirmation = await fetch(url, { redirect: 'manual' })
  assert(confirmation.status === 302 || confirmation.status === 303)
  const destination = new URL(confirmation.headers.get('location'))
  assert.equal(destination.origin, 'http://127.0.0.1:3000')
  const params = new URLSearchParams(destination.hash.slice(1))
  assert(params.get('access_token') && params.get('refresh_token'))
  return Object.fromEntries(params)
}
async function create(letter) {
  const input = { email: letter + '-' + randomUUID() + '@example.invalid', password: randomUUID() }
  const signup = await post('/auth/v1/signup', input)
  assert(!signup.access_token && !signup.email_confirmed_at)
  const confirmed = await verify(input, 'signup')
  const recover = async () => {
    await post('/auth/v1/recover', { email: input.email })
    return verify(input, 'recovery')
  }
  const login = () => post('/auth/v1/token?grant_type=password', input)
  const session = await login()
  assert(session.user.email_confirmed_at)
  return { session, login, confirmed, recover }
}

export { api, key, DB_URL, post, create }
