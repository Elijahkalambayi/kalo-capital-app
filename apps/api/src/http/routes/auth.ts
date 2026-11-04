import { Hono } from 'hono'
import { loginBody, logoutBody, refreshBody, signupBody } from '@kalo/shared'
import { login, refresh, revokeSession, signup } from '../../domain/services/auth'
import type { AppEnv } from '../../env'
import { sha256Hex } from '../../infra/crypto'
import { requireAuth } from '../middleware/auth'
import { deps, meta } from '../middleware/idempotency'
import { rateLimit } from '../middleware/rateLimit'
import { parseBody } from '../middleware/validate'

export const authRoutes = new Hono<AppEnv>()

authRoutes.use('*', rateLimit('auth'))

authRoutes.post('/signup', async (c) => {
  const body = await parseBody(c, signupBody)
  return c.json(await signup(deps(c), body, meta(c), c.req.header('User-Agent')?.slice(0, 200) ?? null), 201)
})

authRoutes.post('/login', async (c) => {
  const body = await parseBody(c, loginBody)
  return c.json(await login(deps(c), body, meta(c), c.req.header('User-Agent')?.slice(0, 200) ?? null))
})

authRoutes.post('/refresh', async (c) => {
  const body = await parseBody(c, refreshBody)
  return c.json(await refresh(deps(c), body.refreshToken, meta(c)))
})

authRoutes.post('/logout', requireAuth, async (c) => {
  const body = await parseBody(c, logoutBody)
  const auth = c.get('auth')
  const d = deps(c)
  await revokeSession(d, auth.sessionId, 'logout', meta(c), auth.userId)
  if (body.refreshToken) {
    // Also burn the presented refresh token so it can never be rotated.
    await d.db
      .prepare('UPDATE refresh_tokens SET used_at = COALESCE(used_at, ?) WHERE token_hash = ? AND user_id = ?')
      .bind(d.now(), await sha256Hex(body.refreshToken), auth.userId)
      .run()
  }
  return c.json({ ok: true })
})
