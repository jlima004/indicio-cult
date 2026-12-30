import { connection } from 'next/server'
import { assetFor, load, png } from '@/modules/catalog/server/files'
import { readLocal } from '@/modules/catalog/server/read'

export async function GET(request: Request) {
  await connection()
  const headers = {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
  const q = new URL(request.url).searchParams
  const slug = q.get('peca')
  if (slug && q.size === 1) {
    const result = readLocal(request.headers, load)
    if (result.status === 'success') {
      const piece = result.reader.list({ limit: 12 }).items.find((p) => p.slug === slug)
      if (piece) {
        try {
          const asset = assetFor(piece)
          const data = asset && png(asset)
          if (data)
            return new Response(data, { headers: { ...headers, 'Content-Type': 'image/png' } })
        } catch {
          /* Arquivo deixou de estar disponível. */
        }
      }
    }
  }
  return new Response(null, { status: 404, headers })
}
