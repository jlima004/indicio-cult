import 'server-only'

import type { SetAllCookies } from '@supabase/ssr'
import type { NextResponse } from 'next/server'

// O SDK pode enviar cabeçalhos só no primeiro lote. Aplicar ao destino final,
// inclusive quando o handler ou Proxy escolher um redirect ou uma resposta de erro.
export function sessionResponse() {
  const cookies: Parameters<SetAllCookies>[0] = []
  const headers = new Headers()
  const setAll: SetAllCookies = (batch, values) => {
    cookies.push(...batch)
    for (const [name, value] of Object.entries(values)) headers.set(name, value)
  }
  function finish(response: NextResponse, privateRoute = true) {
    try {
      for (const [name, value] of headers) response.headers.set(name, value)
      if (privateRoute || cookies.length) {
        const cache = response.headers.get('cache-control') ?? ''
        if (!cache.includes('private') || !cache.includes('no-store'))
          response.headers.set('cache-control', 'private, no-store')
        response.headers.set('referrer-policy', 'no-referrer')
      }
      for (const { name, value, options } of cookies) response.cookies.set(name, value, options)
      return response
    } catch {
      throw new Error('Falha ao persistir sessão.')
    }
  }
  return { setAll, finish }
}
