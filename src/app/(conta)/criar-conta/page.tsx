import { Suspense } from 'react'
import { Account } from '../account'
export const metadata = { title: 'Criar conta' }
export default function Page() {
  return (
    <Suspense>
      <Account signup={true} />
    </Suspense>
  )
}
