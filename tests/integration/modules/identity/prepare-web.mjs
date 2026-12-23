// Exclusively for a verified, fresh, isolated CLI stack. Pipe stdout to private supervisor.
import { readFileSync } from 'node:fs'
import { randomBytes, createHash } from 'node:crypto'
import pg from 'pg'

async function prepare() {
  const status = JSON.parse(readFileSync(0, 'utf8'))
  const db = new URL(status.DB_URL)
  const anon = status.ANON_KEY
  if (
    db.protocol !== 'postgresql:' ||
    db.host !== '127.0.0.1:58322' ||
    db.username !== 'postgres' ||
    !db.password ||
    db.pathname !== '/postgres' ||
    db.search ||
    db.hash ||
    status.API_URL !== 'http://127.0.0.1:58321' ||
    (status.MAILPIT_URL ?? status.INBUCKET_URL) !== 'http://127.0.0.1:58324' ||
    JSON.parse(Buffer.from(anon.split('.')[1], 'base64url')).role !== 'anon' ||
    process.stdout.isTTY
  )
    throw Error()
  const client = new pg.Client({
    host: '127.0.0.1',
    port: 58322,
    user: 'postgres',
    database: 'postgres',
    password: decodeURIComponent(db.password),
    ssl: false,
  })
  await client.connect()
  try {
    const { rows } = await client.query('select 1 from auth.users limit 1')
    if (rows.length) throw Error()
    const password = randomBytes(32).toString('hex')
    await client.query(
      `create role identity_limit_test login password '${password}' in role identity_limit_client`,
    )
    process.stdout.write(
      JSON.stringify({
        IDENTITY_LOCAL: '1',
        IDENTITY_DB_PASSWORD: password,
        IDENTITY_HMAC: randomBytes(32).toString('hex'),
        IDENTITY_ANON_SHA256: createHash('sha256').update(anon).digest('hex'),
        NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
        NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000',
      }),
    )
  } finally {
    await client.end()
  }
}
prepare().catch(() => {
  console.error('Local preparation failed')
  process.exit(1)
})
