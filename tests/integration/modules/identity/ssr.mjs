import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { requests } from './request.mjs'
import { api, key } from './stack.mjs'

process.env.NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:3000'
process.env.NEXT_PUBLIC_SUPABASE_URL = api
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = key
const src = new URL('../../../../src/', import.meta.url)
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/headers')
      return next(new URL('./request.mjs', import.meta.url).href, context)
    if (specifier.startsWith('@/'))
      return next(new URL(specifier.slice(2) + '.ts', src).href, context)
    if (context.parentURL?.startsWith(src.href) && specifier.startsWith('.'))
      return next(specifier + '.ts', context)
    return next(specifier, context)
  },
})
const { withCustomerResource } =
  await import('../../../../src/modules/identity/server/authorization.ts')
const { myProfile } = await import('../../../../src/modules/identity/server/profile.ts')
hooks.deregister()

export async function ssr(session, owner, expected, consult = true) {
  const value =
    'base64-' +
    Buffer.from(
      JSON.stringify({
        ...session,
        expires_at: JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url')).exp,
      }),
    ).toString('base64url')
  const store = { getAll: () => [{ name: 'sb-127-auth-token', value }] }
  let consulted = false
  const result = await requests.run(store, () =>
    withCustomerResource({
      owner: async () => {
        consulted = true
        return owner
      },
      execute: async () => myProfile(),
    }),
  )
  assert(consulted === consult)
  assert.deepEqual(
    result,
    expected ? { ok: true, value: expected } : { ok: false, message: 'Acesso indisponível.' },
  )
}
