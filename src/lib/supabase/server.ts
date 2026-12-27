import 'server-only'

import { createServerClient, type SetAllCookies } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

import { publicEnv } from '@/lib/env/public'

import { sessionResponse } from './response'
import type { Database } from './database.types'

// Uma instância por requisição. Em RSC, ler sob Suspense e deixar a
// renovação a cargo do Proxy. Não usar para operações que gravam sessão.
export async function createClient() {
  return requestClient(() => {})
}

// Handlers que gravam sessão devem devolver finish(resposta) após a operação.
export async function createRouteClient(transport?: typeof fetch) {
  const { setAll, finish } = sessionResponse()
  return { client: await requestClient(setAll, transport), finish }
}

async function requestClient(
  setAll: SetAllCookies,
  transport?: typeof fetch,
): Promise<SupabaseClient<Database>> {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      global: transport ? { fetch: transport } : undefined,
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll,
      },
    },
  )
}
