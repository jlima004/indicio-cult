import { describe, expect, it } from 'vitest'

import {
  confirmation,
  confirmationPreview,
  recovery,
  recoveryPreview,
} from '@/modules/email/server/templates/auth'

const placeholder = '{{ .ConfirmationURL }}'

describe.each([
  {
    artifact: recovery,
    preview: recoveryPreview,
    subject: 'Redefinir sua senha.',
    action: 'Redefinir minha senha',
    url: 'https://example.invalid/preview/recovery',
  },
  {
    artifact: confirmation,
    preview: confirmationPreview,
    subject: 'Confirme seu e-mail.',
    action: 'Confirmar meu e-mail',
    url: 'https://example.invalid/preview/confirmation',
  },
])('Supabase Auth — $subject', ({ artifact, preview, subject, action, url }) => {
  it('reserves both HTML contexts and the plain alternative for the managed URL', () => {
    expect(artifact.subject).toBe(subject)
    expect(artifact.html.match(/{{.*?}}/g)).toEqual([placeholder, placeholder])
    expect(artifact.html).toContain(`href="${placeholder}"`)
    expect(artifact.html).toContain(`>${placeholder}<`)
    expect(artifact.text.match(/{{.*?}}/g)).toEqual([placeholder])
    expect(artifact.text).toContain(`${action}\n${placeholder}`)
    expect(artifact.html + artifact.text).not.toMatch(/https?:|example\.invalid/)
  })

  it('previews only the synthetic action without external resources or active content', () => {
    expect(preview).toEqual({
      subject,
      html: artifact.html.replaceAll(placeholder, url),
      text: artifact.text.replace(placeholder, url),
    })
    const doc = new DOMParser().parseFromString(preview.html, 'text/html')
    expect(doc.querySelectorAll('a')).toHaveLength(1)
    expect(doc.querySelector('a')?.textContent).toContain(action)
    expect(doc.querySelector('a')?.getAttribute('href')).toBe(url)
    expect(doc.body?.textContent).toContain(url)
    expect(doc.querySelector('script,form,link,img,iframe,style,[src]')).toBeNull()
    expect(preview.html).not.toMatch(/url\(|var\(|\son\w+=|{{/)
    expect(preview.text).not.toMatch(/[<>]|{{/)
  })

  it('preserves language, hierarchy, wrapping and font fallbacks', () => {
    const doc = new DOMParser().parseFromString(preview.html, 'text/html')
    expect(doc.title).toBe(subject)
    expect(doc.documentElement.lang).toBe('pt-BR')
    expect(doc.body.firstElementChild?.getAttribute('lang')).toBe('pt-BR')
    expect(doc.querySelectorAll('h1')).toHaveLength(1)
    expect(doc.querySelector('h1')?.textContent).toContain(subject)
    expect(doc.querySelector('table:not([role="presentation"])')).toBeNull()
    expect(preview.html).toContain('width:100%')
    expect(preview.html).toContain('word-break:break-all')
    expect(preview.html).toContain('Georgia,serif')
    expect(preview.html).toContain('Arial,sans-serif')
    expect(doc.body?.textContent).toContain('Indicio Cult')
    expect(doc.body?.textContent).toContain('ignore esta mensagem')
  })
})

it('keeps the confirmation copy and action together', () => {
  expect(confirmationPreview.text).toMatchInlineSnapshot(`
    "Indicio Cult

    Confirme seu e-mail.

    Para concluir seu cadastro, confirme que este endereço de e-mail é seu.

    Confirmar meu e-mail
    https://example.invalid/preview/confirmation

    Se você não iniciou este cadastro, ignore esta mensagem."
  `)
})

it('keeps the recovery copy and action together', () => {
  expect(recoveryPreview.text).toMatchInlineSnapshot(`
    "Indicio Cult

    Redefinir sua senha.

    Recebemos um pedido para redefinir sua senha. Use o link abaixo para escolher uma nova.

    Redefinir minha senha
    https://example.invalid/preview/recovery

    Se você não fez este pedido, ignore esta mensagem. Sua senha continuará a mesma."
  `)
})
