import { createServerClient } from '@supabase/ssr'
import {
  getRedirectUrl,
  getRewrittenUrl,
  unstable_doesMiddlewareMatch,
} from 'next/experimental/testing/server'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { config, proxy, RETRY_AFTER_SECONDS } from '@/proxy'
import { decideProxyAction, isHealthPath, isProtectedPath } from '@/lib/proxy/rules'

const nuvemshopPaths = [
  '/api/webhooks/nuvemshop/events',
  '/api/webhooks/nuvemshop/store-redact',
  '/api/webhooks/nuvemshop/customers-redact',
  '/api/webhooks/nuvemshop/customers-data-request',
]

type CookieAdapter = {
  getAll: () => { name: string; value: string }[]
  setAll?: (
    cookies: { name: string; value: string; options: Record<string, unknown> }[],
    headers: Record<string, string>,
  ) => Promise<void> | void
}

type CreateServerClientOptions = Parameters<typeof createServerClient>[2]

const mocks = vi.hoisted(() => ({
  env: { MAINTENANCE_MODE: false },
  getClaims: vi.fn(),
  getSession: vi.fn(),
  loadMaintenanceHtml: vi.fn(
    async () =>
      '<!doctype html><html><body>O arquivo está em ajuste. Voltamos em breve.</body></html>',
  ),
  publicEnv: {
    NEXT_PUBLIC_SITE_URL: 'https://indiciocult.com.br',
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
  },
}))

vi.mock('@/lib/env', () => ({ env: mocks.env, publicEnv: mocks.publicEnv }))
vi.mock('@/lib/env/public', () => ({ publicEnv: mocks.publicEnv }))
vi.mock('@/lib/proxy/maintenance', () => ({
  loadMaintenanceHtml: mocks.loadMaintenanceHtml,
}))
vi.mock('@supabase/ssr', () => ({ createServerClient: vi.fn() }))

let cookieAdapter: CookieAdapter | undefined

function request(pathname: string, cookie?: string) {
  return new NextRequest(`https://indiciocult.com.br${pathname}`, {
    headers: cookie ? { cookie } : undefined,
  })
}

describe('regras puras do Proxy', () => {
  it.each(['/conta', '/conta/', '/conta/perfil', '/admin', '/admin/pedidos'])(
    'protege o segmento real %s',
    (pathname) => {
      expect(isProtectedPath(pathname)).toBe(true)
    },
  )

  it.each(['/contabilidade', '/administracao', '/conta-falsa', '/administração'])(
    'não confunde o prefixo de %s com um segmento protegido',
    (pathname) => {
      expect(isProtectedPath(pathname)).toBe(false)
    },
  )

  it('reconhece somente o endpoint operacional de health', () => {
    expect(isHealthPath('/api/health')).toBe(true)
    expect(isHealthPath('/api/healthcheck')).toBe(false)
  })

  it.each(['/', '/conta', '/admin'])('maintenance ganha da sessão em %s', (pathname) => {
    expect(decideProxyAction({ pathname, maintenanceMode: true, hasVerifiedClaims: true })).toBe(
      'maintenance',
    )
  })

  it('maintenance desligada mantém rota pública no fluxo normal', () => {
    expect(
      decideProxyAction({ pathname: '/', maintenanceMode: false, hasVerifiedClaims: false }),
    ).toBe('continue')
  })

  it('health ignora maintenance', () => {
    expect(
      decideProxyAction({
        pathname: '/api/health',
        maintenanceMode: true,
        hasVerifiedClaims: false,
      }),
    ).toBe('continue')
  })

  it('liveness ignora maintenance', () => {
    expect(
      decideProxyAction({ pathname: '/api/live', maintenanceMode: true, hasVerifiedClaims: false }),
    ).toBe('continue')
  })

  it.each(['/conta', '/conta/perfil', '/admin', '/admin/pedidos'])(
    'redireciona %s sem claims verificadas',
    (pathname) => {
      expect(
        decideProxyAction({ pathname, maintenanceMode: false, hasVerifiedClaims: false }),
      ).toBe('redirect')
    },
  )

  it('permite rota protegida com claims verificadas', () => {
    expect(
      decideProxyAction({
        pathname: '/conta',
        maintenanceMode: false,
        hasVerifiedClaims: true,
      }),
    ).toBe('continue')
  })
})

describe('matcher do Proxy', () => {
  it.each([
    '/',
    '/qualquer-coisa',
    '/manutencao',
    '/conta',
    '/conta/perfil',
    '/admin',
    '/admin/pedidos',
    '/api/health',
    '/api/live',
    ...nuvemshopPaths,
    '/_next/staticity',
    '/_next/imagery',
    '/favicon.ico-extra',
  ])('inclui %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
  })

  it.each(['/_next/static/chunk.js', '/_next/image/image.png', '/favicon.ico'])(
    'exclui %s',
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
    },
  )
})

describe('fluxo request/response do Proxy', () => {
  it.each([
    '/pecas',
    '/pecas/',
    '/pecas/teste',
    '/busca?q=x',
    '/pecas.rsc',
    '/busca.rsc',
    '/pecas/teste.rsc',
    '/pecas.segments/_tree.segment.rsc',
  ])('fecha %s antes da sessão', async (path) => {
    const response = await proxy(request(path, 'sb-local-auth-token=synthetic'))
    expect(createServerClient).not.toHaveBeenCalled()
    expect(mocks.getClaims).not.toHaveBeenCalled()
    expect(response.status).toBe(404)
    expect(response.headers.has('set-cookie')).toBe(false)
  })

  it.each(['/pecas-extra', '/buscador', '/busca/outra', '/pecas/a/b', '/'])(
    'preserva sessão em %s',
    async (path) => {
      await proxy(request(path))
      expect(mocks.getClaims).toHaveBeenCalledOnce()
    },
  )

  it('mantém manutenção antes do catálogo', async () => {
    mocks.env.MAINTENANCE_MODE = true
    const response = await proxy(request('/pecas'))
    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe('300')
    expect(createServerClient).not.toHaveBeenCalled()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.env.MAINTENANCE_MODE = false
    cookieAdapter = undefined
    vi.mocked(createServerClient).mockImplementation(((
      _url: string,
      _key: string,
      options: CreateServerClientOptions,
    ) => {
      cookieAdapter = options.cookies as CookieAdapter
      return { auth: { getClaims: mocks.getClaims, getSession: mocks.getSession } }
    }) as unknown as typeof createServerClient)
    mocks.getClaims.mockResolvedValue({ data: { claims: null }, error: null })
  })

  it('responde terminalmente com manutenção 503 e Retry-After antes de consultar sessão', async () => {
    mocks.env.MAINTENANCE_MODE = true

    const response = await proxy(request('/conta'))

    expect(response.status).toBe(503)
    expect(getRewrittenUrl(response)).toBeNull()
    expect(response.headers.get('retry-after')).toBe(String(RETRY_AFTER_SECONDS))
    await expect(response.text()).resolves.toContain('O arquivo está em ajuste. Voltamos em breve.')
    expect(createServerClient).not.toHaveBeenCalled()
    expect(mocks.getClaims).not.toHaveBeenCalled()
  })

  it('serve /manutencao diretamente com corpo e 503, sem self-rewrite', async () => {
    mocks.env.MAINTENANCE_MODE = true

    const response = await proxy(request('/manutencao'))

    expect(response.status).toBe(503)
    expect(getRewrittenUrl(response)).toBeNull()
    expect(response.headers.get('retry-after')).toBe(String(RETRY_AFTER_SECONDS))
    await expect(response.text()).resolves.toContain('O arquivo está em ajuste. Voltamos em breve.')
  })

  it('não intercepta health nem o torna dependente de sessão durante maintenance', async () => {
    mocks.env.MAINTENANCE_MODE = true

    const response = await proxy(request('/api/health'))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-middleware-next')).toBe('1')
    expect(createServerClient).not.toHaveBeenCalled()
  })

  it.each([false, true])(
    'permite liveness sem cliente Supabase com maintenance=%s',
    async (mode) => {
      mocks.env.MAINTENANCE_MODE = mode

      const response = await proxy(request('/api/live'))

      expect(response.status).toBe(200)
      expect(response.headers.get('x-middleware-next')).toBe('1')
      expect(createServerClient).not.toHaveBeenCalled()
      expect(mocks.getClaims).not.toHaveBeenCalled()
    },
  )

  it.each(nuvemshopPaths.flatMap((path) => [false, true].map((mode) => [path, mode] as const)))(
    'encaminha %s sem sessão com maintenance=%s',
    async (path, mode) => {
      mocks.env.MAINTENANCE_MODE = mode

      const response = await proxy(request(path))

      expect(response.status).toBe(200)
      expect(response.headers.get('x-middleware-next')).toBe('1')
      expect(getRedirectUrl(response)).toBeNull()
      expect(createServerClient).not.toHaveBeenCalled()
      expect(mocks.getClaims).not.toHaveBeenCalled()
    },
  )

  it.each([
    '/api/webhooks',
    '/api/webhooks/nuvemshop',
    '/api/webhooks/nuvemshop/future',
    ...nuvemshopPaths.flatMap((path) => [`${path}/`, `${path}/extra`, `${path}-extra`]),
  ])('bloqueia variante não allowlisted %s durante maintenance', async (path) => {
    mocks.env.MAINTENANCE_MODE = true

    const response = await proxy(request(path))

    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe(String(RETRY_AFTER_SECONDS))
    expect(createServerClient).not.toHaveBeenCalled()
  })

  it('usa getClaims e deixa rota pública sem sessão continuar', async () => {
    const response = await proxy(request('/'))

    expect(createServerClient).toHaveBeenCalledWith(
      'https://project.supabase.co',
      'anon-key',
      expect.any(Object),
    )
    expect(mocks.getClaims).toHaveBeenCalledOnce()
    expect(mocks.getSession).not.toHaveBeenCalled()
    expect(response.status).toBe(200)
    expect(response.headers.get('x-middleware-next')).toBe('1')
  })

  it('redireciona rota protegida sem claims para / com status 302', async () => {
    const response = await proxy(request('/admin'))

    expect(response.status).toBe(302)
    expect(getRedirectUrl(response)).toBe('https://indiciocult.com.br/')
  })

  it('continua em rota protegida quando getClaims devolve identidade verificada', async () => {
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: 'user-id' } }, error: null })

    const response = await proxy(request('/conta'))

    expect(response.status).toBe(200)
    expect(response.headers.get('x-middleware-next')).toBe('1')
  })

  it('propaga cookies renovados para o request downstream e para o navegador', async () => {
    mocks.getClaims.mockImplementation(async () => {
      await cookieAdapter?.setAll?.(
        [{ name: 'sb-refreshed', value: 'new-token', options: { httpOnly: true, path: '/' } }],
        {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
          Expires: '0',
          Pragma: 'no-cache',
        },
      )
      return { data: { claims: { sub: 'user-id' } }, error: null }
    })

    const response = await proxy(request('/conta', 'existing=1'))

    expect(response.headers.get('x-middleware-request-cookie')).toContain('sb-refreshed=new-token')
    expect(response.cookies.get('sb-refreshed')).toMatchObject({
      value: 'new-token',
      httpOnly: true,
      path: '/',
    })
    expect(response.headers.get('cache-control')).toBe(
      'private, no-cache, no-store, must-revalidate, max-age=0',
    )
    expect(response.headers.get('expires')).toBe('0')
    expect(response.headers.get('pragma')).toBe('no-cache')
  })

  it('preserva cookies e headers do refresh ao trocar a resposta por redirect', async () => {
    mocks.getClaims.mockImplementation(async () => {
      await cookieAdapter?.setAll?.(
        [{ name: 'sb-refreshed', value: 'new-token', options: { httpOnly: true, path: '/' } }],
        {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
          Expires: '0',
          Pragma: 'no-cache',
        },
      )
      return { data: { claims: null }, error: null }
    })

    const response = await proxy(request('/admin', 'existing=1'))

    expect(response.status).toBe(302)
    expect(response.cookies.get('sb-refreshed')).toMatchObject({
      value: 'new-token',
      httpOnly: true,
      path: '/',
    })
    expect(response.headers.get('cache-control')).toBe(
      'private, no-cache, no-store, must-revalidate, max-age=0',
    )
    expect(response.headers.get('expires')).toBe('0')
    expect(response.headers.get('pragma')).toBe('no-cache')
  })

  describe('T11 respostas do Proxy', () => {
    it.each(['normal', 'redirect', 'erro'])('protege %s com múltiplas escritas', async (mode) => {
      mocks.getClaims.mockImplementationOnce(async () => {
        await cookieAdapter?.setAll?.(
          [{ name: 'old', value: '', options: { maxAge: 0, path: '/' } }],
          { Pragma: 'no-cache', Expires: '0' },
        )
        await cookieAdapter?.setAll?.(
          [{ name: 'new', value: 'ok', options: { httpOnly: true, secure: true } }],
          {},
        )
        if (mode === 'erro') throw Error('privado')
        return {
          data: { claims: { sub: 'a' } },
          error: mode === 'redirect' ? Error('privado') : null,
        }
      })
      const response = await proxy(
        request('/conta?next=https://example.org&code=privado', 'old=abc'),
      )
      expect(response.headers.get('cache-control')).toContain('no-store')
      expect(response.headers.get('pragma')).toBe('no-cache')
      expect(response.headers.get('expires')).toBe('0')
      expect(response.cookies.get('old')?.maxAge).toBe(0)
      expect(response.cookies.get('new')).toMatchObject({ httpOnly: true, secure: true })
      if (mode === 'normal')
        expect(response.headers.get('x-middleware-request-cookie')).not.toContain('old=')
      else expect(getRedirectUrl(response)).toBe('https://indiciocult.com.br/')
      expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    })
    it('mantém checkout público e impede cache da conta mesmo sem refresh', async () => {
      mocks.getClaims.mockRejectedValueOnce(Error('privado'))
      const checkout = await proxy(request('/checkout'))
      expect(checkout.status).toBe(200)
      expect(checkout.headers.has('cache-control')).toBe(false)
      mocks.getClaims.mockResolvedValueOnce({ data: { claims: { sub: 'a' } }, error: null })
      expect((await proxy(request('/conta'))).headers.get('cache-control')).toContain('no-store')
    })
  })
})

it.each(['/entrar', '/criar-conta?_rsc=test', '/entrar/sessao'])(
  'nega %s antes do SSR fora da pilha',
  async (path) => {
    vi.clearAllMocks()
    vi.stubEnv('IDENTITY_LOCAL', '1')
    const req = request(path, 'sb-127-auth-token=previous')
    req.headers.set('rsc', '1')
    const res = await proxy(req)
    expect(res.status).toBe(404)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(createServerClient).not.toHaveBeenCalled()
  },
)

it('fecha callback antes do SDK e preserva privacidade durante manutenção', async () => {
  vi.clearAllMocks()
  for (const maintenance of [false, true]) {
    mocks.env.MAINTENANCE_MODE = maintenance
    const result = await proxy(request('/auth/callback?code=invalid'))
    expect(result.status).toBe(maintenance ? 503 : 404)
    expect(result.headers.get('cache-control')).toContain('no-store')
    expect(result.headers.get('referrer-policy')).toBe('no-referrer')
    expect(result.headers.get('x-robots-tag')).toContain('noindex')
  }
  mocks.env.MAINTENANCE_MODE = false
  expect(createServerClient).not.toHaveBeenCalled()
})
