import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

import { catalogAllowed } from '@/modules/catalog/server/access'
import { callbackAllowed, localDemo } from '@/modules/identity/server/demo'
import { env, publicEnv } from '@/lib/env'
import { loadMaintenanceHtml } from '@/lib/proxy/maintenance'
import {
  decideProxyAction,
  isProtectedPath,
  isHealthPath,
  isLivePath,
  isNuvemshopWebhookPath,
} from '@/lib/proxy/rules'
import { sessionResponse } from '@/lib/supabase/response'
import type { Database } from '@/lib/supabase/database.types'

export const RETRY_AFTER_SECONDS = 300

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl
  const callback = /^\/auth\/callback(?:[/.]|$)/i.test(pathname)
  function callbackResponse(response: NextResponse) {
    response.headers.set('x-robots-tag', 'noindex, nofollow')
    return sessionResponse().finish(response)
  }

  if (
    decideProxyAction({
      pathname,
      maintenanceMode: env.MAINTENANCE_MODE,
      hasVerifiedClaims: false,
    }) === 'maintenance'
  ) {
    const response = new NextResponse(await loadMaintenanceHtml(), {
      status: 503,
    })
    response.headers.set('Content-Type', 'text/html; charset=utf-8')
    response.headers.set('Retry-After', String(RETRY_AFTER_SECONDS))
    return callback ? callbackResponse(response) : response
  }
  if (callback)
    return callbackResponse(
      pathname === '/auth/callback' && callbackAllowed(request)
        ? NextResponse.next()
        : new NextResponse(null, { status: 404 }),
    )

  // Endpoints operacionais e webhooks não dependem de sessão da loja.
  if (isHealthPath(pathname) || isLivePath(pathname) || isNuvemshopWebhookPath(pathname)) {
    return NextResponse.next()
  }

  // O Next também pode entregar o caminho normalizado de uma requisição RSC.
  const route = pathname.replace(/(?:\.segments\/.*\.segment)?\.rsc$/, '')
  if (/^\/(?:pecas(?:\/[^/]+)?|busca)\/?$/.test(route)) {
    const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
    if (!catalogAllowed(request.headers)) return new NextResponse(null, { status: 404, headers })
    if (!['GET', 'HEAD'].includes(request.method))
      return new NextResponse(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } })
    return NextResponse.next()
  }

  const pending = sessionResponse()
  const account = /^\/(entrar|criar-conta)(?:[/.]|$)/i.test(pathname)
  if (account) {
    const write = pathname === '/entrar/sessao'
    if (
      !localDemo(request.headers, write) ||
      (write ? request.method !== 'POST' : !['GET', 'HEAD'].includes(request.method)) ||
      [...request.nextUrl.searchParams.keys()].some((key) => key !== '_rsc')
    )
      return pending.finish(new NextResponse(null, { status: 404 }))
    // Only the final handler may commit a mutation's cookies.
    if (write) return pending.finish(NextResponse.next())
  }
  const supabase = createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          pending.setAll(cookiesToSet, headers)
          for (const { name, value, options } of cookiesToSet) {
            if (
              options.maxAge === 0 ||
              (options.expires && options.expires.getTime() <= Date.now())
            )
              request.cookies.delete(name)
            else request.cookies.set(name, value)
          }
        },
      },
    },
  )

  let hasVerifiedClaims = false
  try {
    const { data, error } = await supabase.auth.getClaims()
    hasVerifiedClaims =
      !error && typeof data?.claims?.sub === 'string' && data.claims.sub.trim().length > 0
  } catch {
    // Falha de Auth equivale a visitante apenas neste filtro preliminar.
  }
  const action = decideProxyAction({
    pathname,
    maintenanceMode: false,
    hasVerifiedClaims,
  })

  if (action === 'redirect') {
    // TODO(identity): substituir este gate temporário pelo fluxo de login e,
    // para /admin, pela autorização por papel do módulo responsável.
    return pending.finish(
      NextResponse.redirect(new URL('/', publicEnv.NEXT_PUBLIC_SITE_URL), { status: 302 }),
    )
  }

  return pending.finish(
    NextResponse.next({ request: { headers: request.headers } }),
    account || isProtectedPath(pathname),
  )
}

export const config = {
  matcher: ['/((?!_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$).*)'],
}
