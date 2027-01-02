import { randomUUID } from 'expo-crypto'
import type { ApiErrorBody, AuthResponse, ErrorCode, SessionTokens } from '@kalo/shared'
import { API_URL } from './config'
import { clearTokens, loadTokens, saveTokens } from './tokenStore'

/** Error codes the client adds on top of the API's. */
export type ClientErrorCode = ErrorCode | 'network' | 'timeout' | 'bad_response'

export class ApiError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    message: string,
    readonly status = 0,
    readonly fields: Record<string, string> = {},
    readonly requestId?: string,
    readonly serverRetryable = false,
  ) {
    super(message)
    this.name = 'ApiError'
  }
  /** Safe to retry automatically: transport failures, overload, provider outages, 5xx. */
  get retryable(): boolean {
    return this.serverRetryable || this.code === 'network' || this.code === 'timeout' || this.code === 'rate_limited' || this.status >= 500
  }
  get offline(): boolean {
    return this.code === 'network' || this.code === 'timeout'
  }
}

/** A fresh Idempotency-Key. Create one per user intent and reuse it for every retry of that intent. */
export const newIdempotencyKey = () => randomUUID()

// ---------------------------------------------------------------- session ---
let tokens: SessionTokens | null = null
let refreshing: Promise<boolean> | null = null
const listeners = new Set<(signedIn: boolean) => void>()

export const session = {
  async restore(): Promise<boolean> {
    tokens = await loadTokens()
    if (tokens && tokens.refreshTokenExpiresAt < Date.now()) {
      await this.clear()
      return false
    }
    return tokens !== null
  },
  get signedIn() {
    return tokens !== null
  },
  async set(t: SessionTokens) {
    tokens = t
    await saveTokens(t)
    listeners.forEach((l) => l(true))
  },
  async clear() {
    tokens = null
    await clearTokens()
    listeners.forEach((l) => l(false))
  },
  onChange(fn: (signedIn: boolean) => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  get refreshToken() {
    return tokens?.refreshToken
  },
}

// ---------------------------------------------------------------- request ---
interface RequestOptions {
  body?: unknown
  idempotencyKey?: string
  auth?: boolean
  timeoutMs?: number
  headers?: Record<string, string>
}

async function rawFetch(
  method: string,
  path: string,
  opts: RequestOptions,
  accessToken?: string,
): Promise<{ status: number; json: unknown; requestId?: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000)
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey
  let res: Response
  try {
    res = await fetch(API_URL + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body), signal: controller.signal })
  } catch (e) {
    const aborted = (e as { name?: string })?.name === 'AbortError'
    throw new ApiError(aborted ? 'timeout' : 'network', aborted ? 'The server took too long to respond.' : 'Can’t reach Kalo right now. Check your connection.')
  } finally {
    clearTimeout(timer)
  }
  const text = await res.text()
  let json: unknown = null
  if (text) {
    try {
      json = JSON.parse(text)
    } catch {
      throw new ApiError('bad_response', 'The server sent an unexpected response.', res.status)
    }
  }
  return { status: res.status, json, requestId: res.headers.get('X-Request-Id') ?? undefined }
}

function toError(status: number, json: unknown): ApiError {
  const e = (json as ApiErrorBody | null)?.error
  if (e?.code) return new ApiError(e.code, e.message, status, e.fields ?? {}, e.requestId, e.retryable ?? false)
  return new ApiError(status >= 500 ? 'internal_error' : 'bad_response', 'Something went wrong. Please try again.', status)
}

/**
 * Single-flight refresh: concurrent 401s share one refresh call, so a burst of
 * queries never races two rotations (the server would treat the second as a
 * reused token and revoke the whole session family).
 */
function refreshOnce(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      const rt = tokens?.refreshToken
      if (!rt) return false
      try {
        const r = await rawFetch('POST', '/v1/auth/refresh', { body: { refreshToken: rt } })
        if (r.status === 200) {
          await session.set((r.json as AuthResponse).tokens)
          return true
        }
        if (r.status === 401 || r.status === 400) await session.clear()
        return false
      } catch {
        return false // offline: keep tokens, try again later
      } finally {
        setTimeout(() => (refreshing = null), 0)
      }
    })()
  }
  return refreshing
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, opts: RequestOptions = {}): Promise<T> {
  const auth = opts.auth ?? true
  if (auth && tokens && tokens.accessTokenExpiresAt - 30_000 < Date.now()) await refreshOnce()
  let r = await rawFetch(method, path, opts, auth ? tokens?.accessToken : undefined)
  if (r.status === 401 && auth && tokens) {
    if (await refreshOnce()) r = await rawFetch(method, path, opts, tokens?.accessToken)
    else if (!tokens) throw new ApiError('session_expired', 'Your session has ended. Please log in again.', 401)
  }
  if (r.status >= 200 && r.status < 300) return r.json as T
  throw toError(r.status, r.json)
}

export async function logout() {
  const rt = tokens?.refreshToken
  try {
    if (rt) await api('POST', '/v1/auth/logout', { body: { refreshToken: rt }, timeoutMs: 5000 })
  } catch {
    // Best effort; the local session is cleared regardless.
  }
  await session.clear()
}

/** Friendly copy for an error, falling back to the server's message. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  return 'Something went wrong. Please try again.'
}
