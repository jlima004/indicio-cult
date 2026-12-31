import { fstatSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { catalogAllowed } from '@/modules/catalog/server/access'
import { Suspense } from 'react'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { readLocal } from '@/modules/catalog/server/read'
import { load, photo } from '@/modules/catalog/server/files'
import { project, type Params } from '@/modules/catalog/server/grid'
import { Catalog, Frame, Loading } from '@/modules/catalog/ui/Catalog'

export const metadata = { title: 'Peças', robots: { index: false, follow: false } }
type Props = { searchParams: Promise<Params> }
async function Results({ searchParams }: Props) {
  const request = await headers()
  if (!catalogAllowed(request)) notFound()
  // Somente o supervisor de prova pausa a leitura, truncando o índice auxiliar.
  for (let i = 0; i < 200 && fstatSync(6).size === 0; i++) await delay(50)
  const result = readLocal(request, load)
  if (result.status === 'disabled') notFound()
  return <Catalog initial={project(result, await searchParams, photo)} />
}
export default function Page(props: Props) {
  return (
    <Frame>
      <Suspense fallback={<Loading />}>
        <Results {...props} />
      </Suspense>
    </Frame>
  )
}
