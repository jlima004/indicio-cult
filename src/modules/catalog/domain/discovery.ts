import type { Collection, Piece, Query, Variant } from '@/modules/catalog/domain/schema'

export function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function curated(a: Piece | Collection, b: Piece | Collection) {
  return a.order - b.order || compare(a.id, b.id)
}
function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function priceOf(v: Variant) {
  return v.promotion ?? v.regular
}
function match(values: string[], value: string) {
  return !values.length || values.includes(value)
}

function card(piece: Piece, q: Query) {
  if (!match(q.collections, piece.collectionId) || !piece.themes.some((t) => match(q.themes, t)))
    return []
  const eligible = piece.colors.flatMap((c) =>
    match(q.colors, c.color)
      ? c.variants.filter((v) => {
          if (!v.enabled || !match(q.sizes, v.size)) return false
          const cents = priceOf(v)
          if (cents === null) return q.min === undefined && q.max === undefined
          return (q.min === undefined || cents >= q.min) && (q.max === undefined || cents <= q.max)
        })
      : [],
  )
  // A indisponibilidade de todas as opções não oculta a peça na grade geral.
  if (
    !eligible.length &&
    (q.colors.length || q.sizes.length || q.min !== undefined || q.max !== undefined)
  )
    return []
  const prices = eligible.map(priceOf).filter((p) => p !== null)
  return [
    {
      ...piece,
      minimum: prices.length ? Math.min(...prices) : null,
      varies: new Set(prices).size > 1,
    },
  ]
}

export function listPieces(pieces: Piece[], q: Query) {
  const matches = pieces.flatMap((p) => card(p, q))
  matches.sort((a, b) => {
    if (q.sort === 'curated') return curated(a, b)
    const tie = compare(a.id, b.id)
    if (q.sort === 'recent') return compare(b.published, a.published) || tie
    if (a.minimum === null) return b.minimum === null ? tie : 1
    if (b.minimum === null) return -1
    return (q.sort === 'asc' ? a.minimum - b.minimum : b.minimum - a.minimum) || tie
  })
  const start = (q.page - 1) * q.limit
  return {
    items: matches.slice(start, start + q.limit),
    total: matches.length,
    hasNext: start + q.limit < matches.length,
  }
}
