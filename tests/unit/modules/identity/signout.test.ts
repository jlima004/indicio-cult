// @vitest-environment node
import { createServerClient } from '@supabase/ssr'
import { expect, it, vi } from 'vitest'
import { logoutTransport } from '@/modules/identity/server/signout'

const origin = 'http://127.0.0.1:58321'
const name = 'sb-127-auth-token'
const encoded =
  'base64-' +
  Buffer.from(
    JSON.stringify({
      access_token: 'synthetic',
      refresh_token: 'fixture',
      expires_at: Math.floor(Date.now() / 1000) + 600,
    }),
  ).toString('base64url')

it.each([0, 401, 403, 404, 500, 204, -1])('SDK real, resposta controlada %i', async (status) => {
  const send = vi.fn(async () => {
    if (status === -1) throw Error()
    return status === 204
      ? new Response(null, { status })
      : Response.json({ message: 'invalid' }, { status })
  })
  const transport = logoutTransport(origin, 'global', send)
  const removed: string[] = []
  const client = createServerClient(origin, 'fixture', {
    global: { fetch: transport.fetch },
    cookies: {
      getAll: () =>
        status
          ? [
              { name: name + '.0', value: encoded.slice(0, 40) },
              { name: name + '.1', value: encoded.slice(40) },
            ]
          : [],
      setAll: (batch) => {
        for (const c of batch) if (c.options.maxAge === 0) removed.push(c.name)
      },
    },
  })
  const { error } = await client.auth.signOut({ scope: 'global' })
  if ([0, 401, 403, 404, 204].includes(status)) expect(error).toBeNull()
  expect(send).toHaveBeenCalledTimes(status ? 1 : 0)
  if (status) expect(removed.sort()).toEqual([name + '.0', name + '.1'])
  expect(transport.result()).toBe(
    status === 204 ? 'confirmed' : !status ? 'unsent' : status === -1 ? 'unknown' : 'rejected',
  )
})
it('204 alheio não confirma a saída global', async () => {
  const transport = logoutTransport(
    origin,
    'global',
    async () => new Response(null, { status: 204 }),
  )
  await transport.fetch(origin + '/auth/v1/logout?scope=local', { method: 'POST' })
  await transport.fetch(origin + '/auth/v1/logout?scope=global', { method: 'GET' })
  expect(transport.result()).toBe('unsent')
})
