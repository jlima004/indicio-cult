// Copiado pelo supervisor apenas para a aplicação temporária.
import { fstatSync, readSync } from 'node:fs'
import { connection } from 'next/server'
import { readLocal } from '@/modules/catalog/server/read'

function load() {
  const file = fstatSync(3)
  if (!file.isFile() || !file.size || file.size > 1024 * 1024) throw Error()
  const bytes = Buffer.alloc(file.size)
  if (readSync(3, bytes, 0, file.size, 0) !== file.size) throw Error()
  try {
    return JSON.parse(bytes.toString())
  } catch {
    return null
  }
}

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
function reply(data: { status: string }, code = 200) {
  return Response.json(data, { status: data.status === 'invalid' ? 400 : code, headers })
}

export async function GET(request: Request) {
  await connection()
  const result = readLocal(request.headers, load)
  if (result.status === 'disabled') return new Response(null, { status: 404, headers })
  if (result.status !== 'success')
    return reply({ status: result.status === 'invalid' ? 'invalid-data' : 'unavailable' }, 503)
  const { reader } = result
  const { pathname, searchParams: q } = new URL(request.url)
  const id = ({ id }: { id: string }) => id
  if (pathname === '/busca') {
    const term = q.get('q') ?? ''
    const group = q.has('suggest') ? reader.suggest(term) : reader.search(term)
    const data = {
      status: group.status,
      pieces: group.pieces.map(id),
      collections: group.collections.map(id),
    }
    return reply(data)
  }
  if (pathname === '/pecas') {
    const input: Record<string, unknown> = {}
    for (const key of ['collections', 'colors', 'sizes', 'themes']) input[key] = q.getAll(key)
    for (const key of ['page', 'min', 'max', 'limit'])
      if (q.has(key)) input[key] = Number(q.get(key))
    if (q.has('sort')) input.sort = q.get('sort')
    const page = reader.list(input)
    const data = {
      status: page.status,
      items: page.items.map(({ id, minimum }) => ({ id, minimum })),
      total: page.total,
      hasNext: page.hasNext,
      collections: reader.collections().items.map(id),
    }
    return reply(data)
  }
  const slug = pathname.slice('/pecas/'.length)
  const { status, piece } = reader.detail(slug)
  if (!piece) return reply({ status }, status === 'not-found' ? 404 : 200)
  const selection = reader.select(slug, q.get('color') ?? 'Preta', q.get('size') ?? 'GG')
  const data = {
    status: selection.status,
    id: piece.id,
    enabled: selection.enabled,
    price: selection.price,
  }
  return reply(data)
}
