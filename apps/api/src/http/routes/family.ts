import { Hono } from 'hono'
import {
  emptyBody,
  familyAcceptBody,
  familyCreateBody,
  familyFreezeBody,
  familyInviteBody,
  familyLimitBody,
  familyShareBody,
  familySpendBody,
} from '@kalo/shared'
import {
  acceptFamilyInvite,
  cancelFamilyInvite,
  createFamilyPot,
  getFamily,
  inviteToFamily,
  leaveFamily,
  markFamilyNoticesSeen,
  removeFamilyMember,
  setFamilyFreeze,
  setFamilyLimit,
  setFamilyShare,
  simulateFamilyShift,
  spendFromFamily,
} from '../../domain/services/family'
import type { AppEnv } from '../../env'
import { requireAuth } from '../middleware/auth'
import { deps, meta, mutate } from '../middleware/idempotency'
import { rateLimit } from '../middleware/rateLimit'
import { parseBody } from '../middleware/validate'

/** Family Pot (prototype, test money only). Every route acts on the signed-in person. */
export const familyRoutes = new Hono<AppEnv>()

familyRoutes.use('*', requireAuth, rateLimit('api'))

const OPTIONAL = { required: false } as const
const MONEY = { required: true } as const
const uid = (c: { get(k: 'auth'): { userId: string } }) => c.get('auth').userId

familyRoutes.get('/', async (c) => c.json(await getFamily(deps(c), uid(c))))

familyRoutes.post('/', async (c) => {
  const body = await parseBody(c, familyCreateBody)
  return mutate(c, body, OPTIONAL, (d, idem) => createFamilyPot(d, uid(c), body, meta(c), idem))
})
familyRoutes.post('/invites', async (c) => {
  const body = await parseBody(c, familyInviteBody)
  return mutate(c, body, OPTIONAL, (d, idem) => inviteToFamily(d, uid(c), body, meta(c), idem))
})
familyRoutes.post('/invites/:id/cancel', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => cancelFamilyInvite(d, uid(c), c.req.param('id'), meta(c), idem))
})
familyRoutes.post('/invites/accept', async (c) => {
  const body = await parseBody(c, familyAcceptBody)
  return mutate(c, body, OPTIONAL, (d, idem) => acceptFamilyInvite(d, uid(c), body, meta(c), idem))
})
familyRoutes.post('/share', async (c) => {
  const body = await parseBody(c, familyShareBody)
  return mutate(c, body, OPTIONAL, (d, idem) => setFamilyShare(d, uid(c), body, meta(c), idem))
})
familyRoutes.post('/members/:id/limit', async (c) => {
  const body = await parseBody(c, familyLimitBody)
  return mutate(c, body, OPTIONAL, (d, idem) => setFamilyLimit(d, uid(c), c.req.param('id'), body, meta(c), idem))
})
familyRoutes.post('/members/:id/freeze', async (c) => {
  const body = await parseBody(c, familyFreezeBody)
  return mutate(c, body, OPTIONAL, (d, idem) => setFamilyFreeze(d, uid(c), c.req.param('id'), body, meta(c), idem))
})
familyRoutes.post('/members/:id/remove', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => removeFamilyMember(d, uid(c), c.req.param('id'), meta(c), idem))
})
familyRoutes.post('/leave', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => leaveFamily(d, uid(c), meta(c), idem))
})
familyRoutes.post('/spend', async (c) => {
  const body = await parseBody(c, familySpendBody)
  return mutate(c, body, MONEY, (d, idem) => spendFromFamily(d, uid(c), body, meta(c), idem))
})
familyRoutes.post('/simulate-shift', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => simulateFamilyShift(d, uid(c), meta(c), idem))
})
familyRoutes.post('/notices/seen', async (c) => {
  await markFamilyNoticesSeen(deps(c), uid(c))
  return c.json({ ok: true })
})
