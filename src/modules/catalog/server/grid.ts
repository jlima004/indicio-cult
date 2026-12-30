import 'server-only'
import type { Piece } from '../domain/schema'
import type { readLocal } from './read'

export type Params = Record<string, string | string[] | undefined>
type Card = {
  name: string
  collection: string
  price: string
  image: { url: string; alt: string } | null
}
export type Grid = {
  status: 'invalid' | 'empty' | 'error' | 'incomplete' | 'success'
  selected: string
  collections: { id: string; name: string }[]
  items: Card[]
  total: number | null
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
function price(minimum: number | null, varies: boolean) {
  if (minimum === null) return 'Preço indisponível'
  return (varies ? 'A partir de ' : '') + brl.format(minimum / 100)
}

export function project(
  result: ReturnType<typeof readLocal>,
  query: Params,
  image: (piece: Piece) => Card['image'],
): Grid {
  const { collections: selected = '', page = '1' } = query
  const invalid: Grid = { status: 'invalid', selected: '', collections: [], items: [], total: null }
  if (
    Object.keys(query).some((k) => !['collections', 'page', '_rsc'].includes(k)) ||
    typeof selected !== 'string' ||
    (query.collections !== undefined && !/^C0[123]$/.test(selected)) ||
    (page !== '1' && page !== '2')
  )
    return invalid
  if (result.status !== 'success') return { ...invalid, selected, status: 'error' }
  const { reader } = result
  const groups = reader.collections()
  const collections = groups.items.map(({ id, name }) => ({ id, name }))
  const names = new Map(collections.map((c) => [c.id, c.name]))
  if (selected && !names.has(selected) && groups.status !== 'incomplete') return invalid
  const list = reader.list({
    collections: selected ? [selected] : [],
    limit: page === '2' ? 12 : 8,
  })
  if (list.status === 'invalid' || list.total > 12) return invalid
  const partial = list.status === 'incomplete'
  if (!partial && page === '2' && list.total <= 8) return invalid
  return {
    status: list.status,
    selected,
    collections,
    total: partial ? null : list.total,
    items: list.items.map((piece) => ({
      name: piece.name,
      collection: names.get(piece.collectionId)!,
      price: price(piece.minimum, piece.varies),
      image: image(piece),
    })),
  }
}
