'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import s from './account.module.css'

const titles = {
  login: 'Entrar',
  signup: 'Criar conta',
  complete: 'Concluir cadastro',
  requested: 'Confira seu e-mail',
  active: 'Minha conta',
  unknown: 'Minha sessão',
}
const unavailable = 'Não foi possível continuar agora. Tente novamente mais tarde.'
const short = 'Use pelo menos 8 caracteres.'
type Screen = keyof typeof titles
type Terms = { body: string; version: string }

function Arrow() {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="16"
      viewBox="0 0 24 16"
      fill="none"
      stroke="currentColor"
    >
      <path d="M0 8h23m-7-7 7 7-7 7" />
    </svg>
  )
}
export function AccountForm({ initial, terms }: { initial: Screen; terms?: Terms }) {
  const [screen, setScreen] = useState(initial)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initial === 'unknown' ? unavailable : '')
  const [field, setField] = useState('')
  const lock = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const signup = screen === 'signup'
  const credentials = signup || screen === 'login'
  const complete = screen === 'complete'
  const active = screen === 'active'
  useEffect(() => {
    if (location.pathname === '/entrar' && location.href.includes('#')) {
      history.replaceState(history.state, '', '/entrar')
    }
    document.getElementById('retorno')?.focus()
    function clear() {
      form.current?.reset()
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  function fail(message: string, target = 'status') {
    setError(message)
    setField(target)
    requestAnimationFrame(() => document.getElementById(target)?.focus())
  }
  function send(payload: object, serialize: boolean) {
    const post = () =>
      fetch('/entrar/sessao', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-Identity': '1' },
        body: JSON.stringify(payload),
      })
    // Serialize even the first two submissions, before the browser has any cookie.
    return serialize ? navigator.locks.request('ic-signup', post) : post()
  }
  async function restart() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      const response = await send({ action: 'restart' }, true)
      if ((await response.json()).state === 'restart') {
        location.replace('/criar-conta')
        return
      }
    } catch {
      // Keep the current form available.
    }
    fail(unavailable)
    setBusy(false)
    lock.current = false
  }
  const reset = (
    <button type="button" disabled={busy} onClick={restart}>
      Reiniciar cadastro
    </button>
  )
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    const node = event.currentTarget
    const data = new FormData(node)
    const logout = active || (event.nativeEvent as SubmitEvent).submitter?.id === 'logout'
    const email = String(data.get('email') ?? '')
    const password = String(data.get('password') ?? '')
    const displayName = String(data.get('displayName') ?? '')
    const accepted = data.has('accepted')
    if (!logout) {
      if (credentials && !/^[a-z0-9._+-]{1,64}@example\.invalid$/i.test(email.trim()))
        return fail('Use um e-mail de teste em @example.invalid.', 'email')
      if (signup && Array.from(password).length < 8) return fail(short, 'password')
      if (credentials && !password) return fail('Informe sua senha.', 'password')
      if (
        complete &&
        (/\p{Cc}/u.test(displayName) ||
          !displayName.trim() ||
          Array.from(displayName.trim()).length > 100)
      )
        return fail('Informe de 1 a 100 caracteres.', 'displayName')
      if (complete && !accepted) return fail('Confirme o aceite para continuar.', 'accepted')
    }
    lock.current = true
    setBusy(true)
    setError('')
    setField('')
    setVisible(false)
    const payload = logout
      ? { action: 'logout' }
      : credentials
        ? { action: screen, email, password }
        : { action: 'complete', displayName, accepted, version: terms?.version }
    if (credentials) (node.elements.namedItem('password') as HTMLInputElement).value = ''
    try {
      const response = await send(payload, signup)
      const { state } = await response.json()
      if (state === 'requested') {
        node.reset()
        setScreen('requested')
        requestAnimationFrame(() => document.getElementById('title')?.focus())
      } else if (state === 'denied') fail('Não foi possível entrar com esses dados.', 'password')
      else if (state === 'pause') fail('Aguarde um pouco e tente novamente.')
      else if (state === 'short') fail(short, 'password')
      else if (state === 'changed') {
        node.reset()
        location.replace('#revisao')
        location.reload()
        return
      } else if (state === 'continue' || state === 'signedOut' || state === 'home') {
        node.reset()
        location.replace(
          state === 'home' ? '/' : state === 'signedOut' ? '/entrar' : '/criar-conta',
        )
        return
      } else fail(unavailable)
    } catch {
      fail(unavailable)
    }
    lock.current = false
    setBusy(false)
  }
  function props(id: string) {
    return {
      id,
      name: id,
      required: true,
      'aria-invalid': field === id,
      'aria-describedby': field === id ? 'status' : undefined,
    }
  }
  return (
    <>
      {!active && <p className={s.micro}>Minha conta</p>}
      <h1 id="title" tabIndex={-1}>
        {titles[screen]}
        <span className="text-accent">.</span>
      </h1>
      {screen === 'login' && (
        <p id="retorno" role="status" tabIndex={-1} className={s.lead}>
          Abriu o link de confirmação? Tente entrar com sua senha. Se não conseguir, reinicie o
          cadastro.
        </p>
      )}
      {active && <p className={s.lead}>Sua sessão está ativa.</p>}
      {signup && (
        <p className={s.lead}>
          Confirme seu e-mail e entre com a senha que escolher. Depois, informe seu nome e aceite os
          termos.
        </p>
      )}
      {screen === 'requested' ? (
        <>
          <p role="status">Se for necessário confirmar seu e-mail, você receberá as instruções.</p>
          <p className={s.lead}>
            Abra o link neste navegador e dispositivo em até cinco minutos. Se já havia um pedido
            aberto, use o primeiro link ou reinicie o cadastro. Depois, entre com sua senha.
          </p>
          <a className={s.cta} href="/entrar">
            Ir para entrar <Arrow />
          </a>
          <div className={s.links}>{reset}</div>
          <p id="status" role="status" tabIndex={-1} className={s.error}>
            {error}
          </p>
        </>
      ) : (
        <form ref={form} noValidate onSubmit={submit} method="post" action="/entrar/sessao">
          <fieldset disabled={busy}>
            {credentials && (
              <>
                <label htmlFor="email">E-mail</label>
                <input
                  {...props('email')}
                  type="email"
                  autoComplete="username"
                  placeholder="voce@exemplo.com"
                />
                <label htmlFor="password">Senha</label>
                <div className={s.password}>
                  <input
                    {...props('password')}
                    type={visible ? 'text' : 'password'}
                    autoComplete={signup ? 'new-password' : 'current-password'}
                    aria-describedby={field === 'password' ? 'status' : signup ? 'hint' : undefined}
                  />
                  <button
                    type="button"
                    onClick={() => setVisible(!visible)}
                    aria-controls="password"
                    aria-pressed={visible}
                  >
                    {visible ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                {signup && error !== short && (
                  <p id="hint" className={s.hint}>
                    {short}
                  </p>
                )}
              </>
            )}
            {complete && (
              <>
                <label htmlFor="displayName">Nome</label>
                <input {...props('displayName')} autoComplete="name" />
                <p className={s.hint}>Se você já tem perfil, seu nome original será mantido.</p>
                <p className={s.micro}>Termos de teste</p>
                <p>{terms?.body}</p>
                <label className={s.accept}>
                  <input {...props('accepted')} type="checkbox" autoComplete="off" />
                  Li e aceito os termos de teste.
                </label>
                <p className={s.changed} id="revisao" role="alert">
                  Os termos mudaram. Leia a nova versão para continuar.
                </p>
              </>
            )}
            <p id="status" role="status" tabIndex={-1} className={s.error}>
              {busy ? 'Processando…' : error}
            </p>
            {screen === 'unknown' && (
              <a href="/criar-conta" className={s.cta}>
                Retomar <Arrow />
              </a>
            )}
            {(credentials || complete) && (
              <button className={s.cta} type="submit">
                {signup ? 'Continuar' : titles[screen]} <Arrow />
              </button>
            )}
            <div className={s.links}>
              {credentials ? (
                signup ? (
                  <>
                    Já tem uma conta? <a href="/entrar">Entrar</a>
                  </>
                ) : (
                  <>
                    Ainda não tem uma conta? <a href="/criar-conta">Criar conta</a> · {reset}
                  </>
                )
              ) : (
                <button id="logout" type="submit">
                  Sair desta sessão
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </>
  )
}
