import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  closeSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { base, host, port, serve, site, signal, supervised, vacant } from './process.mjs'
import { mount, staticFiles, pageCheck } from './visual.mjs'
import { attach } from './media.mjs'
import { check, closed } from './http.mjs'

assert.equal(process.env.CATALOG_LOCAL, '1', 'CATALOG_LOCAL=1 required')
assert.ok(['verify', 'serve', 'verify-ui', 'serve-ui'].includes(process.argv[2]))
const verify = process.argv[2].startsWith('verify')
const ui = process.argv[2].endsWith('-ui')
const kit = ui ? process.argv[3] : undefined
const checkActive = () => (ui ? pageCheck() : check('/pecas'))
await vacant(host)
if (verify) {
  await assert.rejects(vacant('0.0.0.0'), assert.AssertionError)
  const occupant = createServer().listen(port, host)
  await once(occupant, 'listening')
  try {
    await assert.rejects(vacant(host), { code: 'EADDRINUSE' })
    assert.ok(occupant.listening)
  } finally {
    occupant.close()
    await once(occupant, 'close')
  }
}
const root = mkdtempSync('/tmp/catalog-')
const app = join(root, 'app')
const run = 'c2-probe-response-' + randomUUID()
const source = join(root, 'data')
const proof = join(root, 'proof')
const audit = join(root, 'audit')
const log = join(root, 'log')
const read = (file) => readFileSync(file, 'utf8')
const write = (file, data) => writeFileSync(file, data, { mode: 0o600 })
function prepare() {
  mkdirSync(app)
  for (const name of [
    'src',
    'public',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'next.config.ts',
    'postcss.config.mjs',
    'sentry.server.config.ts',
    'node_modules',
  ]) {
    cpSync(name, join(app, name), {
      recursive: true,
      verbatimSymlinks: true,
      filter: (path) => !/(^|\/)\.(env[^/]*|cache|vite|next)(\/|$)/.test(path),
    })
  }
  if (ui) mount(app)
  else
    for (const route of ['pecas', 'pecas/[slug]', 'busca']) {
      const dir = join(app, 'src/app', route)
      mkdirSync(dir, { recursive: true })
      cpSync('tests/tooling/catalog/handler.ts', join(dir, 'route.ts'))
    }
  write(
    join(app, 'src/modules/catalog/server/access.ts'),
    `
 import {localAccess} from './local'
 export const catalogAllowed=(headers:Headers)=>localAccess(headers,'${run}')
 `,
  )
  const proxy = join(app, 'src/proxy.ts')
  let code = read(proxy)
  for (const [line, event] of [
    ['const supabase = createServerClient', 'client'],
    ['const { data, error } = await supabase.auth.getClaims()', 'claims'],
  ]) {
    assert.ok(code.includes(line))
    code = code.replace(line, `appendFileSync(5,'${event}\\n'); ${line}`)
  }
  write(proxy, "import {appendFileSync} from 'node:fs'\n" + code)
}

const enabled = { CATALOG_LOCAL: '1', CATALOG_MODE: 'local-test' }
async function launch(env, work) {
  write(proof, '')
  write(audit, '')
  const fds = []
  try {
    for (const [file, mode] of [
      [log, 'a'],
      [source, 'r'],
      [proof, 'r'],
      [audit, 'a'],
    ])
      fds.push(openSync(file, mode, 0o600))
    const index = join(root, 'index')
    let count = 0
    if (ui) {
      write(index, '[]')
      fds.push(openSync(index, 'r'))
      count = attach(kit, index, fds)
    }
    const [output, ...inputs] = fds
    await serve(
      join(app, '.next/standalone'),
      env,
      ['ignore', output, output, ...inputs],
      async (pid) => {
        assert.equal(read(audit), 'control\n')
        const home = await fetch(site + '/')
        assert.equal(home.status, 200)
        await home.arrayBuffer()
        assert.equal(read(audit), 'control\nclient\nclaims\n')
        await check('/pecas', 404)
        write(proof, [run, process.pid, pid].join('/'))
        await work({ count, index, revoke: () => write(proof, '') })
      },
    )
  } finally {
    for (const fd of fds) closeSync(fd)
  }
  assert.equal(read(audit), 'control\nclient\nclaims\n')
  assert.doesNotMatch(
    read(log),
    /ci-unused-foundation-e2e|c1-portfolio|c2-probe-response|portfolio\.json/,
  )
  console.log('TCP control=1 blocked=0 client=0 claims=0')
}
try {
  prepare()
  await supervised(app, ['node_modules/next/dist/bin/next', 'build'], base, 'inherit')
  // Checar inclusive os chunks de cliente que o standalone não copia.
  for (const dir of ['.next/static', '.next/server/app', 'public']) {
    const path = join(app, dir)
    for (const file of readdirSync(path, { recursive: true, withFileTypes: true })) {
      if (
        !file.isFile() ||
        (dir === '.next/server/app' && !/\.(body|html|rsc|meta)$/.test(file.name))
      )
        continue
      const bytes = readFileSync(join(file.parentPath, file.name))
      for (const marker of [
        'c1-portfolio-',
        'c1-aux-',
        'c2-probe-response',
        'ci-unused-foundation-e2e',
        'SUPABASE_SERVICE_ROLE_KEY',
        'anatomia-do-vazio',
        'biblioteca-noturna',
      ])
        assert.ok(!bytes.includes(marker))
    }
  }
  if (ui) staticFiles(app)
  const fixture = resolve('tests/fixtures/catalog/portfolio.json')
  assert.equal(realpathSync(fixture), fixture)
  const fd = openSync(fixture, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    write(source, readFileSync(fd))
  } finally {
    closeSync(fd)
  }
  if (verify) {
    if (ui) {
      const { verifyGrid } = await import('./verify-grid.mjs')
      await launch(enabled, (state) => verifyGrid(source, state, kit))
    } else {
      const { exercise } = await import('./verify.mjs')
      await launch(enabled, () => exercise(source))
    }
    await launch({}, closed)
    await launch({ CATALOG_LOCAL: '1' }, closed)
    for (const conflicting of [
      { CATALOG_LOCAL: '' },
      { CATALOG_LOCAL: 'true' },
      { NEXT_PUBLIC_SITE_URL: 'http://localhost:3219' },
      { CATALOG_MODE: 'commercial' },
      { IDENTITY_LOCAL: '1' },
    ]) {
      console.log('contradiction', Object.keys(conflicting)[0])
      await launch({ ...enabled, ...conflicting }, closed)
    }
    await assert.rejects(
      launch(enabled, async () => {
        await checkActive()
        throw Error('controlled')
      }),
      /^Error: controlled$/,
    )
  } else {
    await launch(enabled, async () => {
      await checkActive()
      console.log(site + '/pecas — Ctrl+C')
      await signal
    })
  }
} finally {
  rmSync(root, { recursive: true, force: true })
  assert.ok(!existsSync(root))
  await vacant(host)
  console.log('cleanup OK')
}
