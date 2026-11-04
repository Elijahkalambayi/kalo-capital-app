import type { MiddlewareHandler } from 'hono'
import type { AppEnv } from '../../env'
import { sha256Hex } from '../../infra/crypto'
import { newId } from '../../infra/ids'

const REQUEST_ID = /^[A-Za-z0-9_.:-]{8,64}$/

export function clientIp(headers: Headers): string {
  return headers.get('CF-Connecting-IP') ?? headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ?? 'unknown'
}

/**
 * Assigns a request id (echoed as X-Request-Id), a salted hash of the client
 * IP (raw IPs are never stored), and emits ONE structured JSON log line per
 * request. Bodies, tokens and passwords are never logged.
 */
export const requestContext: MiddlewareHandler<AppEnv> = async (c, next) => {
  const started = Date.now()
  const incoming = c.req.header('X-Request-Id')
  const requestId = incoming && REQUEST_ID.test(incoming) ? incoming : newId('req')
  c.set('requestId', requestId)
  c.set('ipHash', (await sha256Hex(`${c.env.IP_HASH_SALT ?? 'kalo-dev-salt'}:${clientIp(c.req.raw.headers)}`)).slice(0, 32))
  await next()
  c.header('X-Request-Id', requestId)
  const auth = c.get('auth') as AppEnv['Variables']['auth'] | undefined
  console.log(
    JSON.stringify({
      level: c.res.status >= 500 ? 'error' : c.res.status >= 400 ? 'warn' : 'info',
      msg: 'request',
      requestId,
      method: c.req.method,
      path: c.req.routePath === '/*' ? new URL(c.req.url).pathname : c.req.routePath,
      status: c.res.status,
      ms: Date.now() - started,
      userId: auth?.userId,
      replayed: c.res.headers.get('Idempotent-Replayed') === 'true' || undefined,
    }),
  )
}
