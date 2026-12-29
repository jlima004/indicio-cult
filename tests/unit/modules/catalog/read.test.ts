import { expect, test, vi } from 'vitest'
import { openCatalog } from '@/modules/catalog/server/synthetic'
import portfolio from '../../../fixtures/catalog/portfolio.json'
import {
  scenario,
  twoColors,
  impossible,
  disabled,
  priceCase,
} from '../../../fixtures/catalog/scenarios'

const config = { mode: 'local-test' }
const open = (data: unknown = portfolio) => openCatalog(config, () => data)
function read(data: unknown = portfolio) {
  const result = open(data)
  if (result.status !== 'success') throw Error(result.status)
  return result.reader
}
const slug = 'anatomia-do-vazio'

test('C1-T02 rejeita IDs duplicados antes da leitura', () => {
  const { data, piece } = scenario()
  piece.id = 'IC-001'
  expect(open(data).status).toBe('invalid')
})

test('C1-T03 rejeita slugs inválidos ou repetidos', () => {
  for (const value of ['perfil-solar', 'Dupla', 'árvore', 'a--b', '-a', 'a/']) {
    const { data, piece } = scenario()
    piece.slug = value
    expect(open(data).status).toBe('invalid')
  }
})

test('C1-T04 rejeita órfãos, ciclos, duplicatas e contradições', () => {
  for (const mutate of [
    ({ piece }: ReturnType<typeof scenario>) => (piece.collectionId = 'missing'),
    ({ data }: ReturnType<typeof scenario>) =>
      Object.assign(data.collections[0]!, { parentId: 'C01' }),
    ({ black }: ReturnType<typeof scenario>) =>
      black.variants.push({ ...black.variants[0]!, enabled: false }),
    ({ black }: ReturnType<typeof scenario>) => (black.variants[0]!.size = 'XX'),
    ({ piece, black }: ReturnType<typeof scenario>) => piece.colors.push(black),
  ]) {
    const s = scenario()
    mutate(s)
    expect(open(s.data).status).toBe('invalid')
  }
})

test('C1-T17 sem autorização inequívoca não executa a carga', () => {
  const load = vi.fn(() => portfolio)
  vi.stubEnv('NEXT_PUBLIC_CATALOG', 'local-test')
  expect(openCatalog().status).toBe('disabled')
  expect(openCatalog(config).status).toBe('disabled')
  for (const value of [
    undefined,
    null,
    {},
    'local-test',
    { ...config, commercial: true },
    { mode: 'production' },
    new URLSearchParams(config),
    new Headers(config),
    new FormData(),
    { cookie: 'mode=local-test' },
  ]) {
    expect(openCatalog(value, load).status).toBe('disabled')
  }
  expect(load).not.toHaveBeenCalled()
})

test('C1-T01 identidade e ordem independem da sequência no JSON', () => {
  const { data } = scenario()
  data.pieces.reverse()
  const catalog = read(data)
  expect(catalog.collections().items.map((c) => c.name)).toEqual([
    'Narrativas Psicológicas',
    'Curadoria Auteur',
    'Biblioteca Noturna',
  ])
  expect(
    catalog
      .list({ limit: 12 })
      .items.map((p) => [p.id, p.name, p.collectionId, p.colors[0]?.color]),
  ).toEqual([
    ['IC-001', 'Perfil Solar', 'C01', 'Natural'],
    ['IC-002', 'Silêncio Ativo', 'C01', 'Preta'],
    ['IC-003', 'Dupla Exposição', 'C01', 'Natural'],
    ['IC-004', 'Anatomia do Vazio', 'C01', 'Preta'],
    ['IC-005', 'A Outra Margem', 'C02', 'Natural'],
    ['IC-006', 'Lua Consciente', 'C02', 'Preta'],
    ['IC-007', 'Plano de Fuga', 'C02', 'Natural'],
    ['IC-008', 'Depois do Corte', 'C02', 'Preta'],
    ['IC-009', 'Herbário', 'C03', 'Natural'],
    ['IC-010', 'Quadros', 'C03', 'Preta'],
    ['IC-011', 'Ex-Líbris', 'C03', 'Natural'],
    ['IC-012', 'O Último Leitor', 'C03', 'Preta'],
  ])
  expect(
    ['Memória', 'Identidade', 'Arquitetura', 'Noite', 'Tempo'].map(
      (t) => catalog.list({ themes: [t] }).total,
    ),
  ).toEqual([4, 3, 4, 4, 2])
  expect(catalog.detail(slug)).toMatchObject({
    guide: { P: { widthCm: 49, lengthCm: 68 }, GG: { widthCm: 58, lengthCm: 77 } },
  })
  expect(catalog.select(slug, 'Preta', 'GG')).toMatchObject({ enabled: false })
  expect(catalog.list({ limit: 12 }).items.map((p) => p.minimum)).toEqual(Array(12).fill(17900))
})

test('C1-T05 acesso direto a não listada e exclusão total de oculta', () => {
  for (const visibility of ['hidden', 'unlisted']) {
    const { data, piece } = scenario()
    piece.visibility = visibility
    const c = read(data)
    expect(c.list().total).toBe(11)
    expect(c.select(slug, 'Preta', 'P').enabled).toBe(visibility === 'unlisted')
    expect(c.search('anatomia').status).toBe('empty')
    expect(c.suggest('anatomia').status).toBe('empty')
    expect(c.detail('perfil-solar').related).toHaveLength(2)
    expect(c.detail(slug).status).toBe(visibility === 'hidden' ? 'not-found' : 'success')
  }
})

test('C1-T06 ocultação herdada até o detalhe', () => {
  const { data } = scenario()
  data.collections[2]!.hidden = true
  Object.assign(data.collections[1]!, { parentId: 'C03' })
  Object.assign(data.collections[0]!, { parentId: 'C02' })
  const c = read(data)
  expect(c.collections().status).toBe('empty')
  expect(c.list().total).toBe(0)
  expect(c.detail(slug).status).toBe('not-found')
  expect(c.search('narrativas').collections).toEqual([])
})

test('C1-T07 preço exato e promoção estritamente menor', () => {
  for (const price of [-1, 1.1, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN]) {
    expect(open(priceCase(price)).status).toBe('invalid')
    expect(open(priceCase(17900, price)).status).toBe('invalid')
  }
  for (const bad of [priceCase(100, 100), priceCase(100, 101), priceCase(null, 50)])
    expect(open(bad).status).toBe('invalid')
  expect(read(priceCase(17900, 15999)).select(slug, 'Preta', 'G')).toMatchObject({
    price: 15999,
    enabled: true,
  })
})

test('C1-T08 preço ausente e seleção são independentes', () => {
  const { data, black } = scenario()
  for (const v of black.variants) v.enabled = false
  expect(read(data).list().total).toBe(12)
  expect(read(data).list({ colors: ['Preta'] }).total).toBe(5)
  const c = read(priceCase(null))
  expect(c.select(slug, 'Preta', 'G')).toMatchObject({ price: null, enabled: true })
  expect(c.list({ sizes: ['G'], max: 17900 }).total).toBe(11)
  expect(read(disabled()).select(slug, 'Natural', 'P').enabled).toBe(false)
  const other = read(twoColors().data)
  expect(other.select(slug, 'Natural', 'M').enabled).toBe(false)
  expect(other.select(slug, 'Natural', 'G')).toMatchObject({
    price: 18900,
    image: null,
    enabled: true,
  })
  expect(other.list().items[3]).toMatchObject({ minimum: 17900, varies: true })
})

test('C1-T09 uma única variante deve cumprir todos os filtros', () => {
  const c = read(impossible())
  expect(c.list({ sizes: ['P'], colors: ['Azul'] }).total).toBe(0)
  expect(c.select(slug, 'Azul', 'P')).toMatchObject({ enabled: false, price: null })
  expect(c.detail(slug).piece?.colors[1]?.variants).toContainEqual({
    size: 'P',
    enabled: false,
    regular: null,
  })
  expect(c.list({ colors: ['Azul'], max: 17900 }).total).toBe(0)
  expect(c.list({ colors: ['Azul'], sizes: ['G'] }).total).toBe(1)
  const main = read()
  const black = { colors: ['Preta'] }
  const m = { ...black, sizes: ['M'] }
  const first = { ...m, collections: ['C01', 'C02'] }
  expect(
    [
      {},
      black,
      m,
      first,
      { ...first, themes: ['Identidade'] },
      { max: 15000 },
      { collections: ['C03'] },
      {},
    ].map((input) => main.list(input).total),
  ).toEqual([12, 6, 6, 4, 2, 0, 4, 12])
  expect(main.list({ themes: ['Tempo', 'Noite'] }).items.map((p) => p.id)).toEqual([
    'IC-006',
    'IC-008',
    'IC-010',
    'IC-011',
    'IC-012',
  ])
})

test('C1-T10 limites inclusivos, entradas inválidas', () => {
  const c = read()
  for (const input of [{ min: 17900 }, { max: 17900 }, { min: 17900, max: 17900 }])
    expect(c.list(input).total).toBe(12)
  for (const input of [
    { min: 2, max: 1 },
    { min: -1 },
    { max: 1.5 },
    { page: 0 },
    { limit: 0 },
    { sizes: ['X'] },
  ])
    expect(c.list(input).status).toBe('invalid')
})

test('C1-T11 menor valor elegível, ausentes ao fim e empate por ID', () => {
  const { data, black, natural } = twoColors()
  black.variants[0]!.regular = 100
  natural.variants[0]!.regular = 20000
  data.pieces[0]!.order = 2
  data.pieces.reverse()
  const c = read(data)
  expect(c.list().items[0]?.id).toBe('IC-001')
  expect(c.list({ sort: 'recent' }).items[0]?.id).toBe('IC-012')
  expect(c.list({ sort: 'asc' }).items[0]?.id).toBe('IC-004')
  expect(c.list({ sort: 'desc' }).items[0]?.id).toBe('IC-001')
  expect(c.list({ sort: 'desc', colors: ['Natural'] }).items[0]?.minimum).toBe(18900)
  for (const sort of ['asc', 'desc'])
    expect(
      read(priceCase(null))
        .list({ sizes: ['G'], sort, limit: 12 })
        .items.at(-1),
    ).toMatchObject({ id: 'IC-004', minimum: null })
})

test('C1-T12 8 + 4 sem perda ou duplicação', () => {
  const c = read()
  const first = c.list()
  const last = c.list({ page: 2 })
  expect(first.items).toHaveLength(8)
  expect(last.items).toHaveLength(4)
  expect([first.hasNext, last.hasNext]).toEqual([true, false])
  expect([...first.items, ...last.items].map((p) => p.id)).toEqual(
    portfolio.pieces.map((p) => p.id),
  )
})

test('C1-T13 detalhe, ausência e relacionadas', () => {
  const c = read()
  expect(c.detail('ausente').status).toBe('not-found')
  expect(c.detail('Não').status).toBe('invalid')
  expect(c.detail(slug).related.map((p) => p.id)).toEqual(['IC-001', 'IC-002', 'IC-003'])
  const result = c.detail(slug)
  if (result.piece) result.piece.name = 'alterada'
  expect(c.detail(slug).piece?.name).toBe('Anatomia do Vazio')
})

test('C1-T14 normalização preserva grafia', () => {
  const c = read()
  expect(c.search('SILENCIO').pieces.map((p) => p.name)).toEqual(['Silêncio Ativo'])
  expect(c.search(' ex   libris ').pieces.map((p) => p.id)).toEqual(['IC-011'])
  expect(c.search('labirinto').status).toBe('empty')
})

test('C1-T15 caracteres úteis e limite por grupo', () => {
  const c = read()
  for (const term of ['b', '-- b .', ' ']) expect(c.suggest(term).pieces).toEqual([])
  expect(c.suggest('bi').pieces).toHaveLength(3)
  expect(c.suggest('bi').collections).toHaveLength(1)
})

test('C1-T16 grupos completos e ausência inconclusiva', () => {
  const c = read()
  expect(c.search('biblioteca').pieces).toHaveLength(4)
  expect(c.search('biblioteca').collections).toHaveLength(1)
  const partial = read({ ...portfolio, complete: false })
  for (const result of [
    partial.search('biblioteca'),
    partial.suggest('bi'),
    partial.list({ max: 1 }),
    partial.detail('ausente'),
    partial.collections(),
  ])
    expect(result.status).toBe('incomplete')
  expect(partial.search('biblioteca').pieces).toHaveLength(4)
})

test('C1-T18 falha comercial não aciona exemplos nem prova ausência', () => {
  const synthetic = vi.fn(() => portfolio)
  const commercial = vi.fn(() => {
    throw Error('offline')
  })
  expect(openCatalog({ mode: 'commercial' }, synthetic).status).toBe('disabled')
  expect(openCatalog(config, commercial).status).toBe('unavailable')
  expect(commercial).toHaveBeenCalledOnce()
  expect(synthetic).not.toHaveBeenCalled()
  expect(openCatalog().status).toBe('disabled')
})

test('C1-T19 leitura local sem rede nem credenciais', () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('offline'))
  try {
    const c = read()
    expect(c.list().total).toBe(12)
    expect(openCatalog().status).toBe('disabled')
    expect(c.detail(slug).status).toBe('success')
    expect(c.search('bi').status).toBe('success')
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    fetch.mockRestore()
  }
})
