'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Symbol } from '@/components/brand/Symbol'
import type { Grid } from '../server/grid'
import s from './grid.module.css'

function Logo() {
  return (
    <Image
      unoptimized
      src="/_next/static/indicio-cult-logo.svg"
      alt="Indicio Cult"
      width={172}
      height={98}
    />
  )
}

export function Frame({ children }: { children: ReactNode }) {
  return (
    <div className={s.frame}>
      <header className={s.wrap}>
        <Logo />
      </header>
      <p className={s.notice}>Demonstração · Dados fictícios, sem opção de compra.</p>
      <main className={s.wrap}>{children}</main>
      <footer>
        <div className={s.wrap}>
          <div>
            <Logo />
            Arte para quem reconhece o indício.
          </div>
          <p>Viver com mais referências.</p>
        </div>
      </footer>
    </div>
  )
}

function Title({ total }: { total: number | null }) {
  return (
    <h1 tabIndex={-1} className="font-serif">
      Peças<span className="text-accent">.</span>
      {total !== null && <small>({total})</small>}
    </h1>
  )
}

function Skeleton() {
  return (
    <div role="status">
      Atualizando peças…
      <div aria-hidden="true" className={s.grid}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}>
            <div className={s.photo} />—<br />—
          </div>
        ))}
      </div>
    </div>
  )
}
export function Loading() {
  return (
    <>
      <Title total={null} />
      <Skeleton />
    </>
  )
}

function Collections({ grid }: { grid: Grid }) {
  const details = useRef<HTMLDetailsElement>(null)
  const name = grid.collections.find((c) => c.id === grid.selected)?.name
  const choices = (
    <form action="/pecas" method="get">
      <button aria-pressed={!grid.selected}>Todas</button>
      {grid.collections.map((c) => (
        <button key={c.id} name="collections" value={c.id} aria-pressed={grid.selected === c.id}>
          {c.name}
        </button>
      ))}
    </form>
  )
  return (
    <nav aria-label="Coleção" className={s.bar}>
      {choices}
      <details
        ref={details}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && details.current) {
            details.current.open = false
            details.current.querySelector('summary')?.focus()
          }
        }}
      >
        <summary>Coleção {name && '· ' + name}</summary>
        {choices}
      </details>
    </nav>
  )
}

function ProductCard({ item, index }: { item: Grid['items'][number]; index: number }) {
  const [missing, setMissing] = useState(false)
  return (
    <article tabIndex={-1}>
      <div className={s.photo}>
        {item.image && !missing ? (
          <Image
            unoptimized
            fill
            loading={index < 2 ? 'eager' : 'lazy'}
            src={item.image.url}
            alt={item.image.alt}
            onError={() => setMissing(true)}
          />
        ) : (
          <span>Imagem indisponível</span>
        )}
      </div>
      <div className={s.info}>
        <div>
          <h2>{item.name}</h2>
          <p>{item.collection}</p>
        </div>
        <span>{item.price}</span>
      </div>
    </article>
  )
}

function All() {
  return (
    <form action="/pecas">
      <button className="underline underline-offset-4">Ver todas as peças</button>
    </form>
  )
}

export function Catalog({ initial }: { initial: Grid }) {
  const [grid, setGrid] = useState(initial)
  const [added, setAdded] = useState(0)
  const [expansion, setExpansion] = useState<'idle' | 'pending' | 'failed' | 'partial' | 'done'>(
    'idle',
  )
  const lock = useRef(false)
  const cards = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function restore() {
      window.location.reload()
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  useEffect(() => {
    if (expansion === 'done')
      cards.current?.querySelectorAll('article')[8]?.focus({ preventScroll: true })
  }, [expansion])
  async function more() {
    if (lock.current) return
    lock.current = true
    setExpansion('pending')
    try {
      const response = await fetch('/pecas/mais.json', { cache: 'no-store' })
      if (!response.ok) throw Error()
      const next: Grid = await response.json()
      if (next.status === 'incomplete') {
        // O subconjunto não substitui os cartões já confirmados.
        setExpansion('partial')
        return
      }
      if (next.status !== 'success') throw Error()
      window.history.pushState(null, '', '/pecas?page=2')
      setAdded(next.items.length - initial.items.length)
      setGrid(next)
      setExpansion('done')
    } catch {
      setExpansion('failed')
    } finally {
      lock.current = false
    }
  }
  const { status, total, items } = grid
  const remaining = total === null ? 0 : total - items.length
  const pending = expansion === 'pending'
  const retryMore = expansion === 'partial' || expansion === 'failed'
  const showCount = !pending && !retryMore
  const retry = (
    <button className={s.action} onClick={() => window.location.reload()}>
      Tentar de novo <span aria-hidden="true">⟶</span>
    </button>
  )
  return (
    <>
      <Title total={showCount ? total : null} />
      {grid.collections.length > 0 && <Collections grid={grid} />}
      {status === 'incomplete' && (
        <div role="alert" className={s.partial}>
          <p>
            Parte do catálogo não carregou. <span>Pode haver outras peças nesta seleção.</span>
          </p>
          {retry}
        </div>
      )}
      {(status === 'error' || status === 'empty' || status === 'invalid') && (
        <section className={s.message} role="status">
          <Symbol className="text-accent size-8" />
          <h2 className="font-serif">
            {status === 'error'
              ? 'Algo saiu do lugar.'
              : status === 'empty'
                ? 'Nenhuma peça.'
                : 'Seleção inválida.'}
          </h2>
          <p>
            {status === 'error'
              ? 'Não foi possível carregar as peças. Sua seleção foi mantida.'
              : status === 'empty'
                ? 'Não há peças nesta seleção.'
                : 'Confira a coleção e o número da página.'}
          </p>
          {status === 'error' ? retry : <All />}
        </section>
      )}
      {!!items.length && (
        <div className={s.grid} ref={cards}>
          {items.map((item, index) => (
            <ProductCard key={item.name + index} item={item} index={index} />
          ))}
        </div>
      )}
      <p className="sr-only" role="status">
        {pending && 'Atualizando peças…'}
        {expansion === 'done' && `Mais ${added} peças carregadas.`}
      </p>
      {status === 'success' && (
        <div className={remaining ? s.more : s.end}>
          <div className={remaining ? s.feedback : undefined}>
            {showCount && (
              <p>
                {items.length} de {total} peças
              </p>
            )}
            {showCount && remaining > 0 && (
              <progress aria-label="Peças exibidas" max={total ?? undefined} value={items.length} />
            )}
            {retryMore && (
              <p role="alert">
                {expansion === 'partial'
                  ? 'Parte do catálogo não carregou. Pode haver outras peças nesta seleção.'
                  : 'Algo saiu do lugar.'}
              </p>
            )}
          </div>
          {remaining > 0 ? (
            <button className={s.action} onClick={more} aria-disabled={pending}>
              {pending
                ? 'Atualizando peças…'
                : retryMore
                  ? 'Tentar de novo'
                  : 'Mostrar mais ' + remaining + ' peças'}{' '}
              <span aria-hidden="true">⟶</span>
            </button>
          ) : (
            <button
              className={s.action}
              onClick={() => {
                document.querySelector('h1')?.focus({ preventScroll: true })
                window.scrollTo(0, 0)
              }}
            >
              Voltar ao topo <span aria-hidden="true">↑</span>
            </button>
          )}
        </div>
      )}
    </>
  )
}
