// In-memory experiment only. Neither a token parser nor a grant for the Data API.
import { takeIntent, type Intent } from '@/modules/identity/server/return-intent'

type Identity = {
  provider: 'email' | 'google' | 'other'
  owner: string
  id: string
  email: string
  verified: boolean
}
export type Evidence = {
  session: {
    subject: string
    id: string
    method: 'oauth' | 'recovery'
    active: boolean
    started: number
    expires: number
  }
  account: { id: string; email: string; pending: boolean; identities: Identity[] }
  proof: {
    source: 'verified-id-token' | 'browser' | 'metadata' | 'amr'
    issuer: string
    subject: string
    session: string
    sub: string
    email: string
    verified: boolean
    issued: number
    expires: number
    hd?: string
  }
  profile: { owner: string; name: string; accepted: string[] }
  resourceOwner: string
  version: string
  now: number
}

function authenticated({ session: s, account: a, proof: p, now }: Evidence) {
  if (
    !s.active ||
    s.method !== 'oauth' ||
    !s.id ||
    !s.subject ||
    s.subject !== a.id ||
    !(s.started <= now && now < s.expires && now - s.started < 720 * 3600000)
  )
    return false
  if (
    p.source !== 'verified-id-token' ||
    p.issuer !== 'https://accounts.google.com' ||
    !p.sub ||
    p.subject !== s.subject ||
    p.session !== s.id ||
    !(s.started <= p.issued && p.issued <= now && now < p.expires)
  )
    return false
  const google = a.identities.filter((i) => i.provider === 'google')
  const email = a.identities.filter((i) => i.provider === 'email')
  return (
    google.length === 1 &&
    google[0]?.id === p.sub &&
    email.length <= 1 &&
    email.every((i) => i.id === a.id) &&
    a.identities.length === google.length + email.length &&
    a.identities.every((i) => i.owner === a.id && i.email === a.email && i.verified === true)
  )
}

export function evaluate(e: Evidence) {
  const { account, profile, proof, resourceOwner, version } = e
  if (!authenticated(e) || profile.owner !== account.id || resourceOwner !== account.id)
    return 'neutral'
  if (
    account.pending ||
    !proof.verified ||
    proof.email !== account.email ||
    !/^([^@\s]+)@([^@\s]+)$/.test(account.email)
  )
    return 'neutral'
  if (!account.email.endsWith('@gmail.com') && !proof.hd?.trim()) return 'independent-proof'
  if (!profile.name.trim() || !version || !profile.accepted.includes(version)) return 'incomplete'
  return 'eligible'
}

// No writes outside this model. An existing name and previous versions are retained.
export function accept(e: Evidence, name: string, version: string, consent: boolean) {
  if (!consent || !version || version !== e.version) return 'neutral'
  const decision = evaluate(e)
  if (decision !== 'incomplete') return decision
  const profile = e.profile
  if (!profile.name.trim() && !name.trim()) return 'incomplete'
  if (!profile.name.trim()) profile.name = name.trim()
  if (!profile.accepted.includes(version)) profile.accepted.push(version)
  return evaluate(e)
}

type Exchange = (code: string) => Promise<Evidence | null>
type Pending = Intent<'provider', Exchange> | Intent<'confirmation', never>
export function simulation() {
  const pending = new Map<string, Pending>()
  return {
    begin(browser: string, exchange: Exchange) {
      if (!browser || pending.has(browser)) return false
      pending.set(browser, { purpose: 'provider', started: 0, ttl: 60000, value: exchange })
      return true
    },
    async finish(browser: string, now: number, code: string, existingSubject?: string) {
      const exchange = takeIntent(pending, browser, 'provider', now)
      if (!exchange || !code) return 'neutral'
      try {
        const result = await exchange(code)
        if (
          !result ||
          (existingSubject !== undefined && result.session.subject !== existingSubject)
        )
          return 'neutral'
        return evaluate(result)
      } catch {
        return 'neutral'
      }
    },
  }
}
