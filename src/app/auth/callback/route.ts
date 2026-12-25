import { NextResponse } from 'next/server'
import { sessionResponse } from '@/lib/supabase/response'
import { callbackAllowed } from '@/modules/identity/server/demo'
import { consumeSignup, exchangeSignup } from '@/modules/identity/server/confirmation'

function privateResponse(response: NextResponse) {
  response.headers.set('x-robots-tag', 'noindex, nofollow')
  return sessionResponse().finish(response)
}
export function HEAD() {
  return privateResponse(new NextResponse(null, { status: 404 }))
}

export async function GET(request: Request) {
  if (!callbackAllowed(request)) return HEAD()
  // Explicit empty fragment prevents inheritance of provider errors.
  const response = privateResponse(NextResponse.redirect('http://127.0.0.1:3000/entrar#', 303))
  try {
    const intent = consumeSignup(request, response)
    const url = new URL(request.url)
    const code = url.searchParams.get('code')
    if (
      intent &&
      url.pathname === '/auth/callback' &&
      code &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(code) &&
      url.search === '?code=' + code
    )
      await exchangeSignup(intent, code)
  } catch {
    console.warn('identity', 'confirmation_indeterminate')
  }
  return response
}
