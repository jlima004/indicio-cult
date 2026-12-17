import 'server-only'

import { readFileSync } from 'node:fs'

// Local artifact generation only. Resolve the approved theme before exporting HTML.
const theme = readFileSync('src/styles/globals.css', 'utf8').match(/@theme inline\s*{([^}]*)}/)?.[1]
function themeToken(name: string) {
  const value = theme?.match(new RegExp(`--color-${name}:\\s*(#[\\da-f]{6});`, 'i'))?.[1]
  if (!value) throw new Error('Missing email theme token')
  return value
}

const managedLink = '{{ .ConfirmationURL }}'

// Private, static copy only. No user data, metadata or redirect parameters.
function layout({
  subject,
  body,
  action,
  notice,
}: {
  subject: string
  body: string
  action: string
  notice: string
}) {
  const text = ['Indicio Cult', subject, body, `${action}\n${managedLink}`, notice].join('\n\n')
  const html = `<!doctype html>
<html lang="pt-BR" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${subject}</title>
</head>
<body style="margin:0;background-color:${themeToken('bg')}">
<table lang="pt-BR" dir="ltr" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;max-width:560px;table-layout:fixed;margin:0 auto">
<tr><td style="padding:32px 24px;font-family:Inter,Arial,sans-serif;font-size:16px;line-height:24px;color:${themeToken('fg')};background-color:${themeToken('bg')}">
<p style="margin:0 0 32px;padding-bottom:12px;border-bottom:2px solid ${themeToken('accent')};font-weight:bold">Indicio Cult</p>
<h1 style="margin:0 0 16px;font-family:'Cormorant Garamond',Georgia,serif;font-size:32px;line-height:38px;font-weight:500">${subject}</h1>
<p style="margin:0 0 24px">${body}</p>
<a href="${managedLink}" style="display:block;padding:12px 16px;background-color:${themeToken('inverse-bg')};color:${themeToken('inverse-fg')};font-weight:bold;text-align:center;text-decoration:underline">${action}</a>
<p style="margin:24px 0 8px">Se o botão não funcionar, copie este endereço e cole no navegador.</p>
<p style="margin:0;word-break:break-all;overflow-wrap:anywhere">${managedLink}</p>
<p style="margin:32px 0 0;padding-top:16px;border-top:1px solid ${themeToken('border')};color:${themeToken('muted')}">${notice}</p>
</td></tr>
</table>
</body>
</html>`
  return Object.freeze({ subject, html, text })
}

function preview(
  { subject, html, text }: ReturnType<typeof layout>,
  path: 'confirmation' | 'recovery',
) {
  const url = `https://example.invalid/preview/${path}`
  return Object.freeze({
    subject,
    html: html.replaceAll(managedLink, url),
    text: text.replace(managedLink, url),
  })
}

export const confirmation = layout({
  subject: 'Confirme seu e-mail.',
  body: 'Para concluir seu cadastro, confirme que este endereço de e-mail é seu.',
  action: 'Confirmar meu e-mail',
  notice: 'Se você não iniciou este cadastro, ignore esta mensagem.',
})
export const confirmationPreview = preview(confirmation, 'confirmation')

export const recovery = layout({
  subject: 'Redefinir sua senha.',
  body: 'Recebemos um pedido para redefinir sua senha. Use o link abaixo para escolher uma nova.',
  action: 'Redefinir minha senha',
  notice: 'Se você não fez este pedido, ignore esta mensagem. Sua senha continuará a mesma.',
})
export const recoveryPreview = preview(recovery, 'recovery')
