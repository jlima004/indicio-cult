import { expect, test } from 'vitest'
import { project, type Params } from '@/modules/catalog/server/grid'
import { openCatalog } from '@/modules/catalog/server/synthetic'
import portfolio from '../../../fixtures/catalog/portfolio.json'
import { priceCase, scenario } from '../../../fixtures/catalog/scenarios'

function grid(params: Params = {}, data: unknown = portfolio) {
  return project(
    openCatalog({ mode: 'local-test' }, () => data),
    params,
    () => null,
  )
}

test('D1-T13/T17 rejeita páginas e seleções inválidas antes de anunciar ausência', () => {
  for (const q of [
    { collections: 'C04' },
    { collections: ['C01', 'C01'] },
    { page: ['2', '2'] },
    { page: '0' },
    { page: '9'.repeat(500) },
    { page: '2', collections: 'C01' },
    { limit: '12' },
    { sort: 'asc' },
  ]) {
    expect(grid(q).status).toBe('invalid')
  }
  expect(grid({}, null).status).toBe('error')
  expect(grid({ collections: 'C01' }, { ...portfolio, pieces: [] }).status).toBe('empty')
})

test('D1-T18 parcial nunca apresenta total ou fim de página', () => {
  for (const pieces of [[], portfolio.pieces.slice(0, 2), portfolio.pieces]) {
    const result = grid({ page: '2' }, { ...portfolio, complete: false, pieces })
    expect(result).toMatchObject({ status: 'incomplete', total: null })
    expect(result.items).toHaveLength(pieces.length)
  }
})

test('D1-T05/T07 visibilidade herdada e cartão sem mídia', () => {
  const { data } = scenario()
  data.collections[0]!.hidden = true
  Object.assign(data.collections[1]!, { parentId: 'C01' })
  data.pieces[8]!.visibility = 'unlisted'
  data.pieces[9]!.visibility = 'hidden'
  expect(grid({}, data).items.map((i) => [i.name, i.image])).toEqual([
    ['Ex-Líbris', null],
    ['O Último Leitor', null],
  ])
})

test('D1-T14 variação, promoção e opção desabilitada', () => {
  const price = (data: unknown) => grid({}, data).items[3]?.price
  expect(price(priceCase(17900, 12001))).toBe('A partir de R$ 120,01')
  const { data, black } = scenario()
  for (const v of black.variants) if (!v.enabled) v.regular = 1
  expect(price(data)).toBe('R$ 179,00')
  for (const v of black.variants) if (v.enabled) Object.assign(v, { regular: null })
  expect(price(data)).toBe('Preço indisponível')
})
