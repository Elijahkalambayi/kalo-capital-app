import type { MiddlewareHandler } from 'hono'
import { makeDeps } from '../../domain/deps'
import { authenticate } from '../../domain/services/auth'
import type { AppEnv } from '../../env'
import { timingSafeEqual } from '../../infra/crypto'
import { AppError } from '../errors'

function bearer(header: string | undefined): string | null {
  const m = header?.match(/^Bearer\s+(\S{10,4096})$/i)
  return m?.[1] ?? null
}

/** Requires a valid, unrevoked access token. */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = bearer(c.req.header('Authorization'))
  if (!token) throw new AppError('unauthorized', 'Please log in.')
  c.set('auth', await authenticate(makeDeps(c.env), token))
  await next()
}

/** Operator endpoints. Disabled entirely unless ADMIN_TOKEN (>= 32 chars) is configured. */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const expected = c.env.ADMIN_TOKEN
  if (!expected || expected.length < 32) throw new AppError('not_found', 'Not found.')
  const token = bearer(c.req.header('Authorization'))
  if (!token || !timingSafeEqual(token, expected)) throw new AppError('forbidden', 'Admin token required.')
  await next()
}
