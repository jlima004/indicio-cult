import { cookies, headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { localDemo } from '@/modules/identity/server/demo'
import { mySituation } from '@/modules/identity/server/profile'
import { AccountForm } from './form'

export async function Account({ signup }: { signup: boolean }) {
  if (!localDemo(await headers())) notFound()
  const session = (await cookies())
    .getAll()
    .some(({ name }) => /^sb-127-auth-token(?:\.\d+)?$/.test(name))
  if (!session) return <AccountForm initial={signup ? 'signup' : 'login'} />
  const status = await mySituation()
  if (!status) return <AccountForm initial="unknown" />
  if (status.eligible) {
    if (signup) redirect('/')
    return <AccountForm initial="active" />
  }
  if (!signup) redirect('/criar-conta')
  return <AccountForm initial="complete" terms={status} />
}
