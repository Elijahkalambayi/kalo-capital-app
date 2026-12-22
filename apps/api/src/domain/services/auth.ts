import type { AuthResponse, LoginBody, SessionTokens, SignupBody } from '@kalo/shared'
import { DEFAULT_CURRENCY, TERMS_VERSION } from '@kalo/shared'
import { sign, verify } from 'hono/jwt'
import { intVar } from '../../env'
import { AppError } from '../../http/errors'
import { hashPassword, randomToken, sha256Hex, verifyPassword } from '../../infra/crypto'
import { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { openUserAccounts } from '../ledger/ledger'
import { audit } from './journal'
import type { RequestMeta } from './mutation'

export const JWT_ISSUER = 'kalo-capital-api'
export const JWT_AUDIENCE = 'kalo-capital-app'
const DAY_MS = 86_400_000

function config(deps: Deps) {
  const secret = deps.env.JWT_SECRET
  // Fail closed: never sign tokens with a missing or weak secret.
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET is not configured (min 32 chars).')
  return {
    secret,
    iterations: intVar(deps.env.PBKDF2_ITERATIONS, 100_000, 1_000, 100_000),
    accessTtlSec: intVar(deps.env.ACCESS_TOKEN_TTL_SECONDS, 900, 60, 3600),
    refreshTtlMs: intVar(deps.env.REFRESH_TOKEN_TTL_DAYS, 30, 1, 90) * DAY_MS,
  }
}

let dummyHash: { iterations: number; hash: Promise<string> } | null = null
/** Verifying against a dummy hash for unknown emails keeps login timing uniform (no account enumeration). */
function dummyHashFor(iterations: number): Promise<string> {
  if (!dummyHash || dummyHash.iterations !== iterations) dummyHash = { iterations, hash: hashPassword('kalo-dummy-password', iterations) }
  return dummyHash.hash
}

async function accessToken(deps: Deps, userId: string, sessionId: string): Promise<{ token: string; expiresAt: number }> {
  const { secret, accessTtlSec } = config(deps)
  const iat = Math.floor(deps.now() / 1000)
  const exp = iat + accessTtlSec
  const token = await sign({ sub: userId, sid: sessionId, iss: JWT_ISSUER, aud: JWT_AUDIENCE, iat, nbf: iat - 5, exp }, secret, 'HS256')
  return { token, expiresAt: exp * 1000 }
}

/** Adds a new session + first refresh token to the batch and returns the tokens. */
async function newSession(deps: Deps, batch: Batch, userId: string, userAgent: string | null): Promise<SessionTokens> {
  const { refreshTtlMs } = config(deps)
  const now = deps.now()
  const sessionId = newId('ses')
  const refresh = randomToken(32)
  const refreshExpires = now + refreshTtlMs
  batch.add(
    'INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    sessionId,
    userId,
    now,
    refreshExpires,
    userAgent?.slice(0, 200) ?? null,
  )
  batch.add(
    'INSERT INTO refresh_tokens (token_hash, session_id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    await sha256Hex(refresh),
    sessionId,
    userId,
    now,
    refreshExpires,
  )
  const access = await accessToken(deps, userId, sessionId)
  return { accessToken: access.token, accessTokenExpiresAt: access.expiresAt, refreshToken: refresh, refreshTokenExpiresAt: refreshExpires }
}

export async function signup(deps: Deps, body: SignupBody, meta: RequestMeta, userAgent: string | null): Promise<AuthResponse> {
  const { iterations } = config(deps)
  const email = body.email.toLowerCase()
  const now = deps.now()
  const userId = newId('usr')
  const passwordHash = await hashPassword(body.password, iterations)
  const batch = new Batch(deps.db)
  batch.add(
    'INSERT INTO users (id, email, password_hash, sim_epoch, currency, created_at, updated_at, terms_version, terms_accepted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    userId,
    email,
    passwordHash,
    now,
    DEFAULT_CURRENCY,
    now,
    now,
    TERMS_VERSION,
    now,
  )
  openUserAccounts(batch, userId, DEFAULT_CURRENCY, now)
  const tokens = await newSession(deps, batch, userId, userAgent)
  audit(batch, { actorType: 'user', actorId: userId, action: 'auth.signup', requestId: meta.requestId, ipHash: meta.ipHash, now })
  await batch.commit() // users.email UNIQUE -> email_taken
  return { tokens, user: { id: userId, email } }
}

export async function login(deps: Deps, body: LoginBody, meta: RequestMeta, userAgent: string | null): Promise<AuthResponse> {
  const { iterations } = config(deps)
  const email = body.email.toLowerCase()
  const user = await deps.db
    .prepare("SELECT id, email, password_hash FROM users WHERE email = ? AND status = 'active'")
    .bind(email)
    .first<{ id: string; email: string; password_hash: string }>()
  const ok = await verifyPassword(body.password, user?.password_hash ?? (await dummyHashFor(iterations)))
  const now = deps.now()
  if (!user || !ok) {
    const batch = new Batch(deps.db)
    audit(batch, { actorType: 'anonymous', action: 'auth.login_failed', target: user?.id ?? null, requestId: meta.requestId, ipHash: meta.ipHash, now })
    await batch.commit()
    throw new AppError('invalid_credentials', 'That email and password do not match.')
  }
  const batch = new Batch(deps.db)
  const tokens = await newSession(deps, batch, user.id, userAgent)
  // Transparent hash upgrade if the iteration count has been raised.
  if (!user.password_hash.startsWith(`pbkdf2$sha256$${iterations}$`))
    batch.add('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(body.password, iterations), user.id)
  audit(batch, { actorType: 'user', actorId: user.id, action: 'auth.login', requestId: meta.requestId, ipHash: meta.ipHash, now })
  await batch.commit()
  return { tokens, user: { id: user.id, email: user.email } }
}

interface RefreshRow {
  token_hash: string
  session_id: string
  user_id: string
  expires_at: number
  used_at: number | null
  revoked_at: number | null
  session_expires_at: number
  user_status: string
  email: string
}

/**
 * Refresh-token rotation. Each refresh token works exactly once; using an
 * already-used token means it was stolen (or replayed), so the whole session
 * family is revoked.
 */
export async function refresh(deps: Deps, token: string, meta: RequestMeta): Promise<AuthResponse> {
  const { refreshTtlMs } = config(deps)
  const now = deps.now()
  const hash = await sha256Hex(token)
  const row = await deps.db
    .prepare(
      `SELECT rt.token_hash, rt.session_id, rt.user_id, rt.expires_at, rt.used_at, s.revoked_at, s.expires_at AS session_expires_at, u.status AS user_status, u.email
       FROM refresh_tokens rt JOIN sessions s ON s.id = rt.session_id JOIN users u ON u.id = rt.user_id WHERE rt.token_hash = ?`,
    )
    .bind(hash)
    .first<RefreshRow>()
  const expired = () => new AppError('session_expired', 'Your session has ended. Please log in again.')
  if (!row) throw expired()
  if (row.used_at !== null) {
    await revokeSession(deps, row.session_id, 'refresh_token_reuse', meta, row.user_id)
    throw expired()
  }
  if (row.revoked_at !== null || row.expires_at <= now || row.session_expires_at <= now || row.user_status !== 'active') throw expired()

  const next = randomToken(32)
  const nextExpires = Math.min(row.session_expires_at, now + refreshTtlMs)
  const batch = new Batch(deps.db)
  // Atomic single use: the new token is inserted only if the old one is still unused, then the old one is consumed.
  batch.add(
    `INSERT INTO refresh_tokens (token_hash, session_id, user_id, created_at, expires_at)
     SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM refresh_tokens WHERE token_hash = ? AND used_at IS NULL)`,
    await sha256Hex(next),
    row.session_id,
    row.user_id,
    now,
    nextExpires,
    hash,
  )
  batch.add('UPDATE refresh_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL', now, hash)
  const results = await batch.commit()
  if ((results[0]?.meta.changes ?? 0) !== 1) {
    // Lost a race with another use of the same token: treat as reuse.
    await revokeSession(deps, row.session_id, 'refresh_token_reuse', meta, row.user_id)
    throw expired()
  }
  const access = await accessToken(deps, row.user_id, row.session_id)
  return {
    tokens: { accessToken: access.token, accessTokenExpiresAt: access.expiresAt, refreshToken: next, refreshTokenExpiresAt: nextExpires },
    user: { id: row.user_id, email: row.email },
  }
}

export async function revokeSession(deps: Deps, sessionId: string, reason: string, meta: RequestMeta, userId: string): Promise<void> {
  const now = deps.now()
  const batch = new Batch(deps.db)
  batch.add('UPDATE sessions SET revoked_at = ?, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL', now, reason, sessionId)
  audit(batch, {
    actorType: 'user',
    actorId: userId,
    action: `auth.session_revoked`,
    target: sessionId,
    requestId: meta.requestId,
    ipHash: meta.ipHash,
    detail: { reason },
    now,
  })
  await batch.commit()
}

/** Verifies an access token and that its session and user are still active. */
export async function authenticate(deps: Deps, token: string): Promise<{ userId: string; sessionId: string }> {
  const { secret } = config(deps)
  let payload: Record<string, unknown>
  try {
    payload = (await verify(token, secret, { alg: 'HS256', iss: JWT_ISSUER, aud: JWT_AUDIENCE })) as Record<string, unknown>
  } catch {
    throw new AppError('session_expired', 'Your session has expired. Please log in again.')
  }
  const userId = typeof payload.sub === 'string' ? payload.sub : ''
  const sessionId = typeof payload.sid === 'string' ? payload.sid : ''
  const row = await deps.db
    .prepare('SELECT s.revoked_at, s.expires_at, u.status FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.user_id = ?')
    .bind(sessionId, userId)
    .first<{ revoked_at: number | null; expires_at: number; status: string }>()
  if (!row || row.revoked_at !== null || row.expires_at <= deps.now() || row.status !== 'active')
    throw new AppError('session_expired', 'Your session has ended. Please log in again.')
  return { userId, sessionId }
}
