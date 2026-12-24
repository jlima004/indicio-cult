import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { Account } from '@/app/(conta)/account'
import { mySituation } from '@/modules/identity/server/profile'

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [{ name: 'sb-127-auth-token.0' }] }),
}))
vi.mock('@/modules/identity/server/demo', () => ({ localDemo: () => ({}) }))
vi.mock('@/modules/identity/server/profile', () => ({ mySituation: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
})

it('oferece saída local ao perfil elegível e mantém a ação disponível se o POST falhar', async () => {
  vi.mocked(mySituation).mockResolvedValueOnce({
    eligible: true,
    version: 'v1',
    body: 'Termos de teste',
  })
  const post = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', post)
  render(await Account({ signup: false }))
  expect(screen.getByRole('heading', { name: /Minha conta/ })).toBeVisible()
  expect(screen.queryByText('Termos de teste')).toBeNull()
  expect(screen.queryByRole('textbox')).toBeNull()
  const exit = screen.getByRole('button', { name: 'Sair desta sessão' })
  fireEvent.click(exit)
  expect(await screen.findByText(/Não foi possível continuar/)).toBeVisible()
  expect(exit).toBeEnabled()
  expect(post).toHaveBeenCalledExactlyOnceWith(
    '/entrar/sessao',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ action: 'logout' }),
    }),
  )
})

it('não infere uma sessão ativa da presença de cookies', async () => {
  vi.mocked(mySituation).mockResolvedValueOnce(null)
  render(await Account({ signup: false }))
  expect(screen.getByRole('link', { name: 'Retomar' })).toHaveAttribute('href', '/criar-conta')
  expect(screen.queryByText('Sua sessão está ativa.')).toBeNull()
})
