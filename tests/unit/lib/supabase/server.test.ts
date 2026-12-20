import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Espia o `createServerClient` real para inspecionar o adaptador de cookies que
// `server.ts` monta; o cliente devolvido continua sendo o verdadeiro.
vi.mock('@supabase/ssr', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@supabase/ssr')>()
  return { ...actual, createServerClient: vi.fn(actual.createServerClient) }
})

const cookieStore = {
  getAll: vi.fn(),
  set: vi.fn(),
}

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => cookieStore),
}))

function target(client: unknown) {
  return client as { supabaseUrl: string; supabaseKey: string }
}

type CookieAdapter = {
  getAll: () => unknown
  setAll?: (
    cookies: { name: string; value: string; options: Record<string, unknown> }[],
    headers: Record<string, string>,
  ) => void
}

function cookieAdapter(): CookieAdapter {
  const options = vi.mocked(createServerClient).mock.calls.at(-1)?.[2]
  if (!options) throw new Error('createServerClient não foi chamado')
  return options.cookies as CookieAdapter
}

async function loadServer() {
  vi.resetModules()
  return import('@/lib/supabase/server')
}

describe('supabase/server (RSC, Route Handlers, Server Actions)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cookieStore.getAll.mockReturnValue([{ name: 'sb-token', value: 'abc' }])
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://indiciocult.com.br')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role-key')
  })

  it('cria um cliente apontando para a URL pública com a anon key (nunca service role)', async () => {
    const { createClient } = await loadServer()

    const client = await createClient()

    expect(target(client).supabaseUrl).toBe('https://abc.supabase.co')
    expect(target(client).supabaseKey).toBe('anon-key')
  })

  it('lê os cookies da requisição via cookies() do Next (getAll)', async () => {
    const { createClient } = await loadServer()
    await createClient()

    expect(cookieAdapter().getAll()).toEqual([{ name: 'sb-token', value: 'abc' }])
  })

  it('RSC delega escrita ao Proxy sem tentar alterar o store', async () => {
    const { createClient } = await loadServer()
    await createClient()
    cookieAdapter().setAll?.([{ name: 'sb-a', value: '1', options: {} }], {})
    expect(cookieStore.set).not.toHaveBeenCalled()
  })
  it('aplica todos os lotes à resposta final do handler', async () => {
    const { createRouteClient } = await loadServer()
    const { finish } = await createRouteClient()
    cookieAdapter().setAll?.([{ name: 'sb-a', value: '1', options: { httpOnly: true } }], {
      Pragma: 'no-cache',
      Expires: '0',
    })
    cookieAdapter().setAll?.([{ name: 'sb-b', value: '', options: { maxAge: 0 } }], {})
    const response = finish(NextResponse.redirect('https://example.org/'))
    expect(response.cookies.get('sb-a')?.httpOnly).toBe(true)
    expect(response.cookies.get('sb-b')?.maxAge).toBe(0)
    expect(response.headers.get('pragma')).toBe('no-cache')
    expect(response.headers.get('expires')).toBe('0')
    expect(response.headers.get('cache-control')).toContain('no-store')
  })
  it('falha de escrita impede sucesso sem expor o erro original', async () => {
    const { createRouteClient } = await loadServer()
    const { finish } = await createRouteClient()
    cookieAdapter().setAll?.([{ name: 'sb-a', value: '1', options: {} }], {})
    const response = NextResponse.next()
    vi.spyOn(response.cookies, 'set').mockImplementation(() => {
      throw Error('privado')
    })
    expect(() => finish(response)).toThrow(/^Falha ao persistir sessão\.$/)
  })
})
