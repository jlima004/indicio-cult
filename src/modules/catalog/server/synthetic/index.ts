import 'server-only'
import { z } from 'zod'
import {
  catalogSchema,
  querySchema,
  slugSchema,
  size,
  type Collection,
} from '@/modules/catalog/domain/schema'
import { curated, listPieces, normalize, priceOf } from '@/modules/catalog/domain/discovery'

const authorization = z.strictObject({ mode: z.literal('local-test') })

// C1 não registra uma fonte padrão. Só o supervisor de testes fornece o carregador.
export function openCatalog(config?: unknown, load?: () => unknown) {
  if (typeof load !== 'function' || !authorization.safeParse(config).success)
    return { status: 'disabled' } as const
  try {
    const parsed = catalogSchema.safeParse(load())
    if (!parsed.success) return { status: 'invalid' } as const
    return { status: 'success', reader: createReader(parsed.data) } as const
  } catch {
    return { status: 'unavailable' } as const
  }
}

function createReader(data: z.infer<typeof catalogSchema>) {
  const byId = new Map(data.collections.map((c) => [c.id, c]))
  function visible(c: Collection): boolean {
    return !c.hidden && (c.parentId === null || visible(byId.get(c.parentId)!))
  }
  const collections = data.collections.filter(visible).sort(curated)
  const ids = new Set(collections.map((c) => c.id))
  const direct = data.pieces.filter((p) => p.visibility !== 'hidden' && ids.has(p.collectionId))
  for (const piece of direct) {
    for (const option of piece.colors) {
      option.variants = size.options.map(
        (value) =>
          option.variants.find((v) => v.size === value) ?? {
            size: value,
            enabled: false,
            regular: null,
          },
      )
    }
  }
  const pieces = direct.filter((p) => p.visibility === 'visible').sort(curated)

  function status(found: boolean): 'incomplete' | 'success' | 'empty' {
    if (!data.complete) return 'incomplete'
    return found ? 'success' : 'empty'
  }

  function list(input: unknown = {}) {
    const parsed = querySchema.safeParse(input)
    if (!parsed.success)
      return { status: 'invalid', items: [], total: null, hasNext: null } as const
    const page = listPieces(pieces, parsed.data)
    return structuredClone({
      ...page,
      status: status(page.items.length > 0),
      selection: parsed.data,
    })
  }

  function detail(slug: string) {
    const valid = slugSchema.safeParse(slug).success
    const piece = valid ? direct.find((p) => p.slug === slug) : undefined
    const related = piece
      ? pieces.filter((p) => p.collectionId === piece.collectionId && p.id !== piece.id).slice(0, 4)
      : []
    const state: 'invalid' | 'incomplete' | 'success' | 'not-found' = !valid
      ? 'invalid'
      : !data.complete
        ? 'incomplete'
        : piece
          ? 'success'
          : 'not-found'
    return structuredClone({ status: state, piece, related, guide: piece ? data.guide : undefined })
  }

  function select(slug: string, color: string, selectedSize: string) {
    const result = detail(slug)
    const option = result.piece?.colors.find((c) => c.color === color)
    const variant = option?.variants.find((v) => v.size === selectedSize)
    const media = option?.primary
    return {
      status: size.safeParse(selectedSize).success && color ? result.status : ('invalid' as const),
      enabled: variant?.enabled ?? false,
      price: variant ? priceOf(variant) : null,
      image:
        media && (media.preview === 'available' || media.original === 'available') ? media : null,
    }
  }

  function groupsFor(input: string, limited: boolean) {
    if (typeof input !== 'string' || input.length > 120)
      return { status: 'invalid', pieces: [], collections: [] } as const
    const term = normalize(input)
    const useful = term.replaceAll(' ', '').length >= 2
    const groups = collections.filter((c) => useful && normalize(c.name).includes(term))
    const hits = pieces.filter(
      (p) =>
        useful && (normalize(p.name).includes(term) || groups.some((c) => c.id === p.collectionId)),
    )
    return structuredClone({
      status: status(Boolean(groups.length || hits.length)),
      pieces: limited ? hits.slice(0, 3) : hits,
      collections: limited ? groups.slice(0, 1) : groups,
    })
  }

  return {
    list,
    detail,
    select,
    search: (term: string) => groupsFor(term, false),
    suggest: (term: string) => groupsFor(term, true),
    collections: () => ({
      status: status(collections.length > 0),
      items: structuredClone(collections),
    }),
  }
}
