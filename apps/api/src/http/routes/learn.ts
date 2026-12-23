import { Hono } from 'hono'
import { learnCoachBody } from '@kalo/shared'
import { answerLearnCoach } from '../../domain/services/learnCoach'
import type { AppEnv } from '../../env'
import { requireAuth } from '../middleware/auth'
import { deps } from '../middleware/idempotency'
import { rateLimit } from '../middleware/rateLimit'
import { parseBody } from '../middleware/validate'
import { currentState } from '../state'

export const learnRoutes = new Hono<AppEnv>()

learnRoutes.use('*', requireAuth, rateLimit('api'))

learnRoutes.post('/coach', async (c) => {
  const body = await parseBody(c, learnCoachBody)
  const state = await currentState(deps(c), c.get('auth').userId)
  return c.json(await answerLearnCoach(c.env, body, state))
})
