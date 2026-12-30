import portfolio from './portfolio.json'

export function scenario() {
  const data = structuredClone(portfolio)
  const piece = data.pieces.find((p) => p.id === 'IC-004')!
  const black = piece.colors[0]!
  const natural = structuredClone(black)
  natural.color = 'Natural'
  natural.primary = {
    ...natural.primary,
    ref: 'c1-aux-7cb3-natural',
    alt: 'Exemplo natural',
    origin: 'pending',
    preview: 'pending',
  }
  for (const variant of natural.variants) {
    variant.regular = 18900
    variant.enabled = variant.size !== 'M'
  }
  return { data, piece, black, natural }
}

export function twoColors() {
  const result = scenario()
  result.piece.colors.push(result.natural)
  return result
}

export function impossible() {
  const { data, black, natural } = twoColors()
  Object.assign(black, { primary: null })
  black.color = 'Vermelha'
  natural.color = 'Azul'
  black.variants = black.variants.filter((v) => v.size === 'P')
  natural.variants = natural.variants.filter((v) => v.size === 'G')
  return data
}

export function priceCase(regular: number | null, promotion?: number) {
  const { data, black } = scenario()
  Object.assign(
    black.variants.find((v) => v.size === 'G')!,
    { regular, promotion },
  )
  return data
}

export function disabled() {
  const { data, natural } = twoColors()
  for (const variant of natural.variants) variant.enabled = false
  return data
}
