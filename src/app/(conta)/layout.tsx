import Link from 'next/link'
import type { ReactNode } from 'react'
import styles from './account.module.css'

export const metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' }
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <div className={styles.panel}>
        <header>
          <Link prefetch={false} href="/" aria-label="Indicio Cult" className={styles.logo} />
          <Link prefetch={false} className={styles.micro} href="/">
            Voltar à loja
          </Link>
        </header>
        <main>
          <p className={styles.micro}>Minha conta</p>
          {children}
        </main>
        <footer className={styles.micro}>
          Indicio Cult <span /> Brasil, sempre cult.
        </footer>
      </div>
      <div className={styles.photo} aria-hidden="true" />
    </div>
  )
}
