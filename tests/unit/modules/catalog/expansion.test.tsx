import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Catalog } from '@/modules/catalog/ui/Catalog'
import { project } from '@/modules/catalog/server/grid'
import { openCatalog } from '@/modules/catalog/server/synthetic'
import portfolio from '../../../fixtures/catalog/portfolio.json'

function page(count: number, complete: boolean, number: '1' | '2') {
  const source = openCatalog({ mode: 'local-test' }, () => ({
    ...portfolio,
    complete,
    pieces: portfolio.pieces.slice(0, count),
  }))
  return project(source, { page: number }, () => null)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test.each([0, 2, 12, 'error'] as const)(
  'R1 preserva a grade e o foco ao expandir com %s',
  async (count) => {
    const initial = page(12, true, '1')
    const next = page(12, true, '2')
    const response = count === 'error' ? { status: 'error' } : page(count, false, '2')
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json(response))
      .mockResolvedValueOnce(Response.json(next))
    vi.stubGlobal('fetch', request)
    const push = vi.spyOn(window.history, 'pushState').mockImplementation(() => {})
    render(<Catalog initial={initial} />)
    const names = () =>
      screen.getAllByRole('article').map((a) => a.querySelector('h2')?.textContent)
    const expand = screen.getByRole('button', { name: /Mostrar mais 4/ })
    expand.focus()
    fireEvent.click(expand)
    const retry = await screen.findByRole('button', { name: /Tentar de novo/ })
    expect(names()).toEqual(initial.items.map((i) => i.name))
    expect(retry).toHaveFocus()
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(
      count === 'error' ? /Algo saiu/ : /Parte do catálogo/,
    )
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Peças\.$/)
    expect(screen.queryByText(/de 12 peças|Voltar ao topo/)).toBeNull()

    fireEvent.click(retry)
    await screen.findByText('12 de 12 peças')
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenLastCalledWith('/pecas/mais.json', { cache: 'no-store' })
    expect(names()).toEqual(next.items.map((i) => i.name))
    await waitFor(() => expect(screen.getAllByRole('article')[8]).toHaveFocus())
    expect(push).toHaveBeenCalledExactlyOnceWith(null, '', '/pecas?page=2')
    expect(screen.queryByRole('alert')).toBeNull()
  },
)
