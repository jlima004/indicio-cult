import { z } from 'zod'

export const slugSchema = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
export const size = z.enum(['P', 'M', 'G', 'GG'])
const theme = z.enum(['Memória', 'Identidade', 'Arquitetura', 'Noite', 'Tempo'])
const label = z
  .string()
  .min(1)
  .max(120)
  .refine((value) => value === value.trim())
const cents = z.int().nonnegative()
const identity = { id: label, slug: slugSchema, name: label, order: z.int().positive() }
const collection = z.strictObject({ ...identity, hidden: z.boolean(), parentId: label.nullable() })
const media = z.strictObject({
  ref: label,
  purpose: z.enum(['primary', 'alternative']),
  alt: label,
  origin: z.enum(['design', 'B2', 'B3', 'pending']),
  preview: z.enum(['available', 'pending']),
  original: z.enum(['available', 'pending']),
  rights: z.literal('pending'),
})
const variant = z
  .strictObject({
    size,
    enabled: z.boolean(),
    regular: cents.nullable(),
    promotion: cents.optional(),
  })
  .refine((v) => v.promotion === undefined || (v.regular !== null && v.promotion < v.regular))

function unique(values: string[]) {
  return new Set(values).size === values.length
}
const color = z
  .strictObject({
    color: label,
    primary: media.nullable(),
    alternative: media.nullable(),
    variants: z.array(variant).min(1).max(4),
  })
  .refine(
    (c) =>
      (!c.primary || c.primary.purpose === 'primary') &&
      (!c.alternative || c.alternative.purpose === 'alternative') &&
      unique(c.variants.map((v) => v.size)),
  )

const piece = z
  .strictObject({
    ...identity,
    published: z.iso.date(),
    collectionId: label,
    themes: z.array(theme).min(1).refine(unique),
    visibility: z.enum(['visible', 'unlisted', 'hidden']),
    copy: z.literal('pending'),
    colors: z.array(color).min(1),
  })
  .refine((p) => unique(p.colors.map((c) => c.color.toLowerCase())))

export type Piece = z.infer<typeof piece>
export type Variant = z.infer<typeof variant>
export type Collection = z.infer<typeof collection>

function distinct(rows: { id: string; slug: string }[]) {
  return unique(rows.map((r) => r.id)) && unique(rows.map((r) => r.slug))
}

export const catalogSchema = z
  .strictObject({
    version: z.literal(1),
    complete: z.boolean(),
    currency: z.literal('BRL'),
    guide: z.record(
      size,
      z.strictObject({ widthCm: z.int().positive(), lengthCm: z.int().positive() }),
    ),
    collections: z.array(collection),
    pieces: z.array(piece),
  })
  .refine(({ collections, pieces }) => {
    if (!distinct(collections) || !distinct(pieces)) return false
    const byId = new Map(collections.map((c) => [c.id, c]))
    for (const collection of collections) {
      const seen = new Set<string>()
      let current: Collection | undefined = collection
      while (current.parentId !== null) {
        if (seen.has(current.id)) return false
        seen.add(current.id)
        current = byId.get(current.parentId)
        if (!current) return false
      }
    }
    return pieces.every((p) => byId.has(p.collectionId))
  })

const choices = <T extends z.ZodType<string>>(schema: T) =>
  z
    .array(schema)
    .max(32)
    .transform((values) => [...new Set(values)])
    .default([])
export const querySchema = z
  .strictObject({
    collections: choices(label),
    themes: choices(theme),
    colors: choices(label),
    sizes: choices(size),
    min: cents.optional(),
    max: cents.optional(),
    sort: z.enum(['curated', 'recent', 'asc', 'desc']).default('curated'),
    page: z.int().positive().max(1000000).default(1),
    limit: z.int().positive().max(100).default(8),
  })
  .refine((q) => q.min === undefined || q.max === undefined || q.min <= q.max)
export type Query = z.infer<typeof querySchema>
