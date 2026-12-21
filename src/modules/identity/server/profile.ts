import 'server-only'

import { z } from 'zod'
import { verifiedRequest } from './authorization'

const completion = z.strictObject({
  displayName: z
    .string()
    .refine(
      (value) =>
        !/\p{Cc}/u.test(value) && [...value.trim()].length >= 1 && [...value.trim()].length <= 100,
    )
    .optional(),
  version: z.string().min(1),
  accepted: z.literal(true),
})
const situation = z.strictObject({
  version: z.string().min(1),
  body: z.string().min(1),
  eligible: z.boolean(),
})
const outcome = z.enum(['created', 'accepted', 'unchanged', 'present_again'])

type RequestClient = NonNullable<Awaited<ReturnType<typeof verifiedRequest>>>['client']

// Cada RPC decide novamente no banco. Nunca compartilhar respostas entre requisições.
async function own<T>(
  schema: z.ZodType<T>,
  invoke: (client: RequestClient) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T | null> {
  try {
    const request = await verifiedRequest()
    if (!request) return null
    const { data, error } = await invoke(request.client)
    if (error) return null
    const parsed = schema.safeParse(data)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function mySituation() {
  return own(situation, (client) => client.rpc('identity_situation'))
}
export function myProfile() {
  return own(z.string().min(1), (client) => client.rpc('identity_profile'))
}
export async function completeProfile(input: unknown) {
  const parsed = completion.safeParse(input)
  if (!parsed.success) return null
  const { displayName, version, accepted } = parsed.data
  return own(outcome, (client) =>
    client.rpc('identity_complete', {
      ...(displayName === undefined ? {} : { p_name: displayName }),
      p_version: version,
      p_accepted: accepted,
    }),
  )
}
