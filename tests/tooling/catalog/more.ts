import { connection } from 'next/server'
import { readLocal } from '@/modules/catalog/server/read'
import { load, photo } from '@/modules/catalog/server/files'
import { project } from '@/modules/catalog/server/grid'

export async function GET(request: Request) {
  await connection()
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
  const result = readLocal(request.headers, load)
  if (result.status === 'disabled' || new URL(request.url).search)
    return new Response(null, { status: 404, headers })
  return Response.json(project(result, { page: '2' }, photo), { headers })
}
