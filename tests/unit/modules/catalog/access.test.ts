import { expect, it, vi } from 'vitest'
import { readLocal } from '@/modules/catalog/server/read'

it.each(['', '1', 'true'])('C2-T01–04 distribuição recusa a carga com flag "%s"', (flag) => {
  vi.stubEnv('CATALOG_LOCAL', flag)
  vi.stubEnv('CATALOG_MODE', 'local-test')
  vi.stubEnv('NEXT_PUBLIC_CATALOG_LOCAL', '1')
  const load = vi.fn()
  const headers = new Headers({
    host: '127.0.0.1:3219',
    origin: 'http://127.0.0.1:3219',
    'x-catalog-local': '1',
    cookie: 'CATALOG_LOCAL=1',
  })
  expect(readLocal(headers, load)).toEqual({ status: 'disabled' })
  expect(load).not.toHaveBeenCalled()
})
