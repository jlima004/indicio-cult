import { Suspense } from 'react'
import { Account } from '../account'
export const metadata = { title: 'Entrar' }
export default function Page() {
  return (
    <Suspense>
      <Account signup={false} />
    </Suspense>
  )
}
