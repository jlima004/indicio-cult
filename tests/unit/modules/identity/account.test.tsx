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
  expect(screen.getByRole('link', { name: 'Retomar' })).toHaveAttribute('href', '/entrar')
  expect(screen.queryByText('Sua sessão está ativa.')).toBeNull()
})

it('explica a recusa antes do envio sem inferir a causa', async () => {
  vi.mocked(mySituation).mockResolvedValueOnce({ eligible: true, version: 'v1', body: 'Teste' })
  const post = vi.fn().mockResolvedValue(Response.json({ state: 'denied' }, { status: 403 }))
  vi.stubGlobal('fetch', post)
  render(await Account({ signup: false }))
  fireEvent.click(screen.getByRole('button', { name: 'Sair de todos os dispositivos' }))
  expect(
    await screen.findByText(
      'Não foi possível validar esta sessão. A saída não foi solicitada. Selecione Retomar para verificar novamente.',
    ),
  ).toBeVisible()
  expect(screen.getByRole('link', { name: 'Retomar' })).toHaveAttribute('href', '/entrar')
  expect(screen.getByRole('button', { name: 'Sair desta sessão' })).toBeEnabled()
  expect(post).toHaveBeenCalledTimes(1)
})

it('informa limpeza local sem prometer revogação no servidor', async () => {
  vi.mocked(mySituation).mockResolvedValueOnce(null)
  const post = vi.fn().mockResolvedValue(Response.json({ state: 'signedOut' }))
  vi.stubGlobal('fetch', post)
  render(await Account({ signup: false }))
  fireEvent.click(screen.getByRole('button', { name: 'Sair desta sessão' }))
  expect(
    await screen.findByText(
      'A sessão foi removida apenas deste navegador. Não foi possível confirmar a saída no servidor.',
    ),
  ).toBeVisible()
  expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/criar-conta')
  expect(post).toHaveBeenCalledTimes(1)
})
