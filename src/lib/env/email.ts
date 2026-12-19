import 'server-only'
import { z } from 'zod'
import { assertNoPublicProviderEnv } from './parse'

const schema = z.object({
  EMAIL_PROVIDER: z.literal('resend'),
  EMAIL_FROM: z.literal('no-reply@mail.indiciocult.com.br'),
  RESEND_API_KEY: z
    .string()
    .max(512)
    .regex(/^re_[a-zA-Z0-9_-]+$/),
})

// Somente na submissão. Não carregar a chave SMTP nem expor erros do parser.
export function getResendConfig() {
  assertNoPublicProviderEnv(process.env)
  const config = schema.safeParse(process.env)
  return config.success ? config.data : null
}
