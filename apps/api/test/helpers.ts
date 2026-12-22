import { env } from 'cloudflare:workers'
import type { MutationResponse, StateDTO } from '@kalo/shared'
import type { Deps } from '../src/domain/deps'
import type { Env } from '../src/env'
import { createApp } from '../src/http/app'

export const app = createApp()
let counter = 0
export const uniq = (p = 'k') => `${p}-${Date.now().toString(36)}-${(++counter).toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export function testDeps(overrides: Partial<Env> = {}, now: () => number = () => Date.now()): Deps {
  return { db: env.DB, env: { ...env, ...overrides }, now }
}

export interface Res<T = any> {
  status: number
  json: T
  headers: Headers
}

/** An API client bound to one person and one client IP (rate limits are per IP/user). */
export class Client {
  token = ''
  refreshToken = ''
  userId = ''
  readonly ip = `10.${counter % 250}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
  constructor(readonly envOverrides: Partial<Env> = {}) {}

  async call<T = any>(method: string, path: string, body?: unknown, opts: { key?: string | false; headers?: Record<string, string> } = {}): Promise<Res<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'CF-Connecting-IP': this.ip, ...(opts.headers ?? {}) }
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    if (opts.key) headers['Idempotency-Key'] = opts.key
    const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, { ...env, ...this.envOverrides })
    const text = await res.text()
    return { status: res.status, json: (text ? JSON.parse(text) : null) as T, headers: res.headers }
  }

  /** Money endpoints: always with a fresh idempotency key unless one is given. */
  money<T = any>(path: string, body: unknown, key = uniq('idem')) {
    return this.call<MutationResponse<T> & { error?: any }>('POST', path, body, { key })
  }

  async signup(email = `${uniq('user')}@example.test`, password = 'correct horse battery') {
    const r = await this.call('POST', '/v1/auth/signup', { email, password, acceptPrototypeTerms: true, acceptTerms: true })
    if (r.status !== 201) throw new Error(`signup failed ${r.status} ${JSON.stringify(r.json)}`)
    this.token = r.json.tokens.accessToken
    this.refreshToken = r.json.tokens.refreshToken
    this.userId = r.json.user.id
    return { email, password }
  }

  async onboard(name = 'Ada Lovelace') {
    await this.signup()
    const id = await this.call('POST', '/v1/me/onboarding/identity-check', { legalName: name, consent: true })
    if (id.status !== 200) throw new Error(`identity failed ${JSON.stringify(id.json)}`)
    const done = await this.call<MutationResponse>('POST', '/v1/me/onboarding/complete', {
      name: 'Ada',
      roles: ['borrower', 'lender', 'credit_builder'],
      risk: 'balanced',
    })
    if (done.status !== 200) throw new Error(`onboarding failed ${JSON.stringify(done.json)}`)
    return done.json.state
  }

  async state(): Promise<StateDTO> {
    const r = await this.call<StateDTO>('GET', '/v1/me/state')
    return r.json
  }

  async ledgerOk() {
    const r = await this.call('GET', '/v1/me/ledger/check')
    return r.json as { ok: boolean; accounts: { id: string; cachedBalance: number; postedBalance: number }[]; unbalancedEntries: string[] }
  }
}

/** Sum of every posting in the book: double entry means this is always exactly 0. */
export async function globalPostingSum(): Promise<number> {
  const row = await env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM postings').first<{ s: number }>()
  return row?.s ?? NaN
}
