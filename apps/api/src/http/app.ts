import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import type { ApiErrorBody } from '@kalo/shared'
import type { AppEnv } from '../env'
import { LedgerInvariantError } from '../infra/db'
import { AppError } from './errors'
import { requestContext } from './middleware/context'
import { authRoutes } from './routes/auth'
import { familyRoutes } from './routes/family'
import { learnRoutes } from './routes/learn'
import { meRoutes } from './routes/me'
import { pilotRoutes } from './routes/pilot'
import { systemRoutes } from './routes/system'

const BODY_LIMIT = 16 * 1024

export function createApp() {
  const app = new Hono<AppEnv>()

  app.use('*', requestContext)
  app.use('*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }))
  app.use(
    '*',
    cors({
      origin: (origin, c) => {
        const allowed = (c.env.CORS_ORIGINS ?? '')
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean)
        if (allowed.includes(origin)) return origin
        // Cloudflare Pages preview deployments of the app project.
        if (/^https:\/\/[a-z0-9-]+\.kalo-capital-app\.pages\.dev$/.test(origin)) return origin
        return null
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id', 'X-Partner-Code'],
      exposeHeaders: ['X-Request-Id', 'Idempotent-Replayed', 'Retry-After'],
      maxAge: 600,
    }),
  )
  app.use(
    '*',
    bodyLimit({
      maxSize: BODY_LIMIT,
      onError: () => {
        throw new AppError('payload_too_large', 'The request body is too large.')
      },
    }),
  )
  app.use('*', async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })

  app.route('/', systemRoutes)
  app.route('/v1/auth', authRoutes)
  app.route('/v1/me', meRoutes)
  app.route('/v1/me/family', familyRoutes)
  app.route('/api/learn', learnRoutes)
  app.route('/v1/learn', learnRoutes)
  app.route('/v1/pilot', pilotRoutes)

  app.notFound((c) => {
    const body: ApiErrorBody = { error: { code: 'not_found', message: 'No such endpoint.', requestId: c.get('requestId') } }
    return c.json(body, 404)
  })

  app.onError((err, c) => {
    const requestId = c.get('requestId') ?? 'unknown'
    if (err instanceof AppError) {
      const body: ApiErrorBody = {
        error: {
          code: err.code,
          message: err.message,
          requestId,
          ...(err.options.fields ? { fields: err.options.fields } : {}),
          ...(err.options.retryable !== undefined ? { retryable: err.options.retryable } : {}),
        },
      }
      return c.json(body, err.status as 400)
    }
    // Never leak internals. Invariant violations are logged loudly: they are always bugs.
    console.log(
      JSON.stringify({
        level: 'error',
        msg: err instanceof LedgerInvariantError ? 'ledger_invariant_violation' : 'unhandled_error',
        requestId,
        error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
        stack: err instanceof Error ? err.stack?.split('\n').slice(0, 6).join(' | ') : undefined,
      }),
    )
    const body: ApiErrorBody = {
      error: { code: 'internal_error', message: 'Something went wrong on our side. Nothing was charged; please try again.', requestId, retryable: true },
    }
    return c.json(body, 500)
  })

  return app
}
