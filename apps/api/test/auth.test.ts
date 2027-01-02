import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { Client, uniq } from './helpers'

describe('auth', () => {
  it('validates sign-up input and requires accepting prototype terms', async () => {
    const c = new Client()
    let r = await c.call('POST', '/v1/auth/signup', { email: 'not-an-email', password: 'short', acceptPrototypeTerms: true, acceptTerms: true })
    expect(r.status).toBe(400)
    expect(r.json.error.code).toBe('validation_failed')
    expect(Object.keys(r.json.error.fields)).toEqual(expect.arrayContaining(['email', 'password']))
    r = await c.call('POST', '/v1/auth/signup', { email: `${uniq()}@example.test`, password: 'password123', acceptPrototypeTerms: true, acceptTerms: true })
    expect(r.status).toBe(400) // common password
    r = await c.call('POST', '/v1/auth/signup', { email: `${uniq()}@example.test`, password: 'correct horse battery' })
    expect(r.status).toBe(400)
    r = await c.call('POST', '/v1/auth/signup', { email: `${uniq()}@example.test`, password: 'correct horse battery', acceptPrototypeTerms: true })
    expect(r.status).toBe(400)
    expect(r.json.error.fields.acceptTerms).toBeTruthy()
  })

  it('stores the Terms version and acceptance time on signup', async () => {
    const c = new Client()
    await c.signup()
    const row = await env.DB.prepare('SELECT terms_version, terms_accepted_at FROM users WHERE id = ?')
      .bind(c.userId)
      .first<{ terms_version: string; terms_accepted_at: number }>()
    expect(row!.terms_version).toBe('2026-12')
    expect(row!.terms_accepted_at).toBeGreaterThan(0)
    const state = await c.call('GET', '/v1/me/state')
    expect(state.json.user.termsVersion).toBe('2026-12')
    expect(state.json.user.termsAcceptedAt).toBe(row!.terms_accepted_at)
  })

  it('stores PBKDF2 hashes, never the password', async () => {
    const c = new Client()
    const { password } = await c.signup()
    const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(c.userId).first<{ password_hash: string }>()
    expect(row!.password_hash).toMatch(/^pbkdf2\$sha256\$\d+\$/)
    expect(row!.password_hash).not.toContain(password)
  })

  it('rejects duplicate emails case-insensitively', async () => {
    const email = `${uniq('dup')}@example.test`
    await new Client().signup(email)
    const r = await new Client().call('POST', '/v1/auth/signup', {
      email: email.toUpperCase(),
      password: 'another good phrase',
      acceptPrototypeTerms: true,
      acceptTerms: true,
    })
    expect(r.status).toBe(409)
    expect(r.json.error.code).toBe('email_taken')
  })

  it('logs in, and gives the same error for wrong password and unknown email', async () => {
    const c = new Client()
    const { email, password } = await c.signup()
    const ok = await new Client().call('POST', '/v1/auth/login', { email, password })
    expect(ok.status).toBe(200)
    expect(ok.json.tokens.accessToken).toBeTruthy()
    const wrong = await new Client().call('POST', '/v1/auth/login', { email, password: 'wrong password here' })
    const unknown = await new Client().call('POST', '/v1/auth/login', { email: `${uniq()}@example.test`, password: 'wrong password here' })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.json.error.message).toBe(unknown.json.error.message)
  })

  it('rotates refresh tokens and revokes the session when an old one is reused', async () => {
    const c = new Client()
    await c.signup()
    const first = c.refreshToken
    const r1 = await c.call('POST', '/v1/auth/refresh', { refreshToken: first })
    expect(r1.status).toBe(200)
    const second = r1.json.tokens.refreshToken
    expect(second).not.toBe(first)
    c.token = r1.json.tokens.accessToken
    expect((await c.call('GET', '/v1/me/state')).status).toBe(200)

    // Replaying the consumed token = theft signal: whole session family is revoked.
    const reuse = await c.call('POST', '/v1/auth/refresh', { refreshToken: first })
    expect(reuse.status).toBe(401)
    expect((await c.call('POST', '/v1/auth/refresh', { refreshToken: second })).status).toBe(401)
    expect((await c.call('GET', '/v1/me/state')).status).toBe(401)
  })

  it('concurrent use of one refresh token yields at most one new token', async () => {
    const c = new Client()
    await c.signup()
    const results = await Promise.all(Array.from({ length: 5 }, () => c.call('POST', '/v1/auth/refresh', { refreshToken: c.refreshToken })))
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1)
  })

  it('logout revokes the access token and burns the refresh token', async () => {
    const c = new Client()
    await c.signup()
    const refresh = c.refreshToken
    expect((await c.call('POST', '/v1/auth/logout', { refreshToken: refresh })).status).toBe(200)
    expect((await c.call('GET', '/v1/me/state')).status).toBe(401)
    expect((await c.call('POST', '/v1/auth/refresh', { refreshToken: refresh })).status).toBe(401)
  })

  it('rejects tampered, malformed and missing tokens', async () => {
    const c = new Client()
    await c.signup()
    const [h, p, s] = c.token.split('.')
    const payload = JSON.parse(atob(p!.replace(/-/g, '+').replace(/_/g, '/')))
    payload.sub = 'usr_someone_else'
    const forged = `${h}.${btoa(JSON.stringify(payload)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.${s}`
    for (const token of [forged, 'garbage', `${h}.${p}.`]) {
      c.token = token
      const r = await c.call('GET', '/v1/me/state')
      expect(r.status).toBe(401)
    }
    c.token = ''
    expect((await c.call('GET', '/v1/me/state')).status).toBe(401)
  })

  it('rate-limits repeated auth attempts from one client', async () => {
    const c = new Client()
    const statuses: number[] = []
    for (let i = 0; i < 40; i++)
      statuses.push((await c.call('POST', '/v1/auth/login', { email: 'nobody@example.test', password: 'wrong password here' })).status)
    expect(statuses).toContain(429)
  })
})

describe('http hardening', () => {
  it('returns structured errors, request ids and security headers', async () => {
    const c = new Client()
    const r = await c.call('GET', '/v1/nope')
    expect(r.status).toBe(404)
    expect(r.json.error).toMatchObject({ code: 'not_found' })
    expect(r.json.error.requestId).toBeTruthy()
    expect(r.headers.get('X-Request-Id')).toBeTruthy()
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(r.headers.get('Cache-Control')).toContain('no-store')
  })

  it('rejects non-JSON bodies and oversized payloads', async () => {
    const c = new Client()
    const { app } = await import('./helpers')
    const notJson = await app.request(
      '/v1/auth/login',
      { method: 'POST', headers: { 'Content-Type': 'text/plain', 'CF-Connecting-IP': c.ip }, body: 'hi' },
      env,
    )
    expect(notJson.status).toBe(400)
    const big = await app.request(
      '/v1/auth/login',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': c.ip }, body: JSON.stringify({ email: 'a'.repeat(20_000) }) },
      env,
    )
    expect(big.status).toBe(413)
  })

  it('CORS allows the app origin only', async () => {
    const { app } = await import('./helpers')
    const ok = await app.request('/health', { headers: { Origin: 'https://kalo-capital-app.pages.dev' } }, env)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://kalo-capital-app.pages.dev')
    const evil = await app.request('/health', { headers: { Origin: 'https://evil.example' } }, env)
    expect(evil.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('admin endpoints need the admin token', async () => {
    const { app } = await import('./helpers')
    expect((await app.request('/admin/ledger/check', {}, env)).status).toBe(403)
    const ok = await app.request('/admin/ledger/check', { headers: { Authorization: `Bearer ${env.ADMIN_TOKEN}` } }, env)
    expect(ok.status).toBe(200)
    expect((await ok.json<{ ok: boolean }>()).ok).toBe(true)
  })
})
