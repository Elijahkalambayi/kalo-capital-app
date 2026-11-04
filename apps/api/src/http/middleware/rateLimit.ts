import type { MiddlewareHandler } from 'hono'
import type { AppEnv, RateLimitBinding } from '../../env'
import { AppError } from '../errors'

/**
 * Fixed-window fallback for environments without the native rate limiter
 * binding (e.g. some local setups). Per-isolate only; production uses the
 * Workers Rate Limiting binding, which is shared across the location.
 */
class MemoryLimiter implements RateLimitBinding {
  private readonly hits = new Map<string, { windowStart: number; count: number }>()
  constructor(
    private readonly limitPerWindow: number,
    private readonly windowMs: number,
  ) {}
  async limit({ key }: { key: string }) {
    const now = Date.now()
    const cur = this.hits.get(key)
    if (!cur || now - cur.windowStart >= this.windowMs) {
      if (this.hits.size > 10_000) this.hits.clear()
      this.hits.set(key, { windowStart: now, count: 1 })
      return { success: true }
    }
    cur.count++
    return { success: cur.count <= this.limitPerWindow }
  }
}

const fallbacks = { auth: new MemoryLimiter(20, 60_000), api: new MemoryLimiter(300, 60_000) }

/** `auth` limits by IP (credential stuffing); `api` limits by user when known, else IP. */
export function rateLimit(kind: 'auth' | 'api'): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const binding = (kind === 'auth' ? c.env.RL_AUTH : c.env.RL_API) ?? fallbacks[kind]
    const auth = c.get('auth') as AppEnv['Variables']['auth'] | undefined
    const key = `${kind}:${auth?.userId ?? c.get('ipHash')}`
    const { success } = await binding.limit({ key })
    if (!success) {
      c.header('Retry-After', '60')
      throw new AppError('rate_limited', 'Too many requests. Please wait a minute and try again.', { retryable: true })
    }
    await next()
  }
}
