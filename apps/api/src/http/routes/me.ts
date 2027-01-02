import { Hono } from 'hono'
import {
  creditDrawBody,
  deleteAccountBody,
  demoRateBody,
  earnedDrawBody,
  earnedPrefsBody,
  emptyBody,
  identityCheckBody,
  investBody,
  marketplaceListingBody,
  marketplaceListingPatchBody,
  marketplacePayBody,
  moneyMovementBody,
  partnerUnlockBody,
  potTopUpBody,
  workLinkBody,
  connectJobBody,
  onboardingCompleteBody,
  profilePatchBody,
  resetBody,
  settingsPatchBody,
  shiftCompleteBody,
} from '@kalo/shared'
import { deleteAccount, exportAccount, resetDemo } from '../../domain/services/account'
import { applyForCredit, drawCredit, repayCredit, settleCredit } from '../../domain/services/credit'
import { invest, listOpportunities } from '../../domain/services/investing'
import {
  createPartnerListing,
  findPartnerByCode,
  getPublishedProduct,
  listPartnerProducts,
  listPublishedProducts,
  payMarketplace,
  toPartnerDTO,
  updatePartnerListing,
} from '../../domain/services/marketplace'
import { topUpPot } from '../../domain/services/pot'
import { completeShift, drawEarned, linkWork, previewEmptyShifts, setDemoRate, setEarnedPrefs } from '../../domain/services/earned'
import { connectJob, unlinkJob } from '../../domain/services/employer'
import { completeOnboarding, identityCheck, updateProfile, updateSettings } from '../../domain/services/profile'
import { advanceMonth } from '../../domain/services/simulation'
import { toPaymentDTO } from '../../domain/services/stateView'
import type { PaymentRow } from '../../domain/services/snapshot'
import { deposit, refreshPaymentResult, withdraw } from '../../domain/services/wallet'
import { ledgerCheck } from '../../domain/reconciliation/reconcile'
import type { AppEnv } from '../../env'
import { notFound } from '../errors'
import { requireAuth } from '../middleware/auth'
import { deps, meta, mutate } from '../middleware/idempotency'
import { rateLimit } from '../middleware/rateLimit'
import { parseBody } from '../middleware/validate'
import { currentState } from '../state'

/** Every route here acts on the authenticated person only; there is no user id in any path. */
export const meRoutes = new Hono<AppEnv>()

meRoutes.use('*', requireAuth, rateLimit('api'))

const MONEY = { required: true } as const
const OPTIONAL = { required: false } as const
const uid = (c: { get(k: 'auth'): { userId: string } }) => c.get('auth').userId

meRoutes.get('/state', async (c) => c.json(await currentState(deps(c), uid(c))))

meRoutes.patch('/profile', async (c) => {
  const body = await parseBody(c, profilePatchBody)
  return mutate(c, body, OPTIONAL, (d, idem) => updateProfile(d, uid(c), body, meta(c), idem))
})
meRoutes.patch('/settings', async (c) => {
  const body = await parseBody(c, settingsPatchBody)
  return mutate(c, body, OPTIONAL, (d, idem) => updateSettings(d, uid(c), body, meta(c), idem))
})

meRoutes.post('/onboarding/identity-check', async (c) => {
  const body = await parseBody(c, identityCheckBody)
  return mutate(c, body, OPTIONAL, (d, idem) => identityCheck(d, uid(c), body, meta(c), idem))
})
meRoutes.post('/onboarding/complete', async (c) => {
  const body = await parseBody(c, onboardingCompleteBody)
  return mutate(c, body, OPTIONAL, (d, idem) => completeOnboarding(d, uid(c), body, meta(c), idem))
})

const paymentReplay = { required: true, refresh: refreshPaymentResult }
meRoutes.post('/wallet/deposits', async (c) => {
  const body = await parseBody(c, moneyMovementBody)
  return mutate(c, body, paymentReplay, (d, idem) => deposit(d, uid(c), body, meta(c), idem!))
})
meRoutes.post('/wallet/withdrawals', async (c) => {
  const body = await parseBody(c, moneyMovementBody)
  return mutate(c, body, paymentReplay, (d, idem) => withdraw(d, uid(c), body, meta(c), idem!))
})
meRoutes.get('/wallet/payments/:id', async (c) => {
  const row = await deps(c).db.prepare('SELECT * FROM payments WHERE id = ? AND user_id = ?').bind(c.req.param('id'), uid(c)).first<PaymentRow>()
  if (!row) throw notFound('Payment')
  return c.json({ payment: toPaymentDTO(row) })
})

meRoutes.get('/opportunities', async (c) => c.json({ opportunities: await listOpportunities(deps(c), uid(c)) }))
meRoutes.post('/investments', async (c) => {
  const body = await parseBody(c, investBody)
  return mutate(c, body, MONEY, (d, idem) => invest(d, uid(c), body, meta(c), idem!))
})
meRoutes.get('/marketplace', async (c) => {
  const category = c.req.query('category')
  return c.json({ products: await listPublishedProducts(deps(c), category || undefined) })
})
meRoutes.get('/marketplace/products/:id', async (c) => c.json({ product: await getPublishedProduct(deps(c), c.req.param('id')) }))
meRoutes.post('/marketplace/pay', async (c) => {
  const body = await parseBody(c, marketplacePayBody)
  return mutate(c, body, MONEY, (d, idem) => payMarketplace(d, uid(c), body, meta(c), idem!))
})

const partnerCode = (c: { req: { header(name: string): string | undefined } }) => c.req.header('X-Partner-Code') ?? ''

meRoutes.post('/partner/unlock', async (c) => {
  const body = await parseBody(c, partnerUnlockBody)
  const partner = await findPartnerByCode(deps(c), body.code)
  return c.json({ partner: toPartnerDTO(partner), products: await listPartnerProducts(deps(c), partner.id) })
})
meRoutes.get('/partner/listings', async (c) => {
  const partner = await findPartnerByCode(deps(c), partnerCode(c))
  return c.json({ partner: toPartnerDTO(partner), products: await listPartnerProducts(deps(c), partner.id) })
})
meRoutes.post('/partner/listings', async (c) => {
  const partner = await findPartnerByCode(deps(c), partnerCode(c))
  const body = await parseBody(c, marketplaceListingBody)
  return mutate(c, body, OPTIONAL, (d, idem) => createPartnerListing(d, uid(c), partner, body, meta(c), idem))
})
meRoutes.patch('/partner/listings/:id', async (c) => {
  const partner = await findPartnerByCode(deps(c), partnerCode(c))
  const body = await parseBody(c, marketplaceListingPatchBody)
  return mutate(c, body, OPTIONAL, (d, idem) => updatePartnerListing(d, uid(c), partner, c.req.param('id'), body, meta(c), idem))
})

meRoutes.post('/pot/top-up', async (c) => {
  const body = await parseBody(c, potTopUpBody)
  return mutate(c, body, MONEY, (d, idem) => topUpPot(d, uid(c), body, meta(c), idem!))
})
meRoutes.post('/work/link', async (c) => {
  const body = await parseBody(c, workLinkBody)
  return mutate(c, body, OPTIONAL, (d, idem) => linkWork(d, uid(c), body, meta(c), idem))
})
meRoutes.post('/work/connect', async (c) => {
  const body = await parseBody(c, connectJobBody)
  return mutate(c, body, OPTIONAL, (d, idem) => connectJob(d, uid(c), body, meta(c), idem))
})
meRoutes.post('/work/unlink', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => unlinkJob(d, uid(c), meta(c), idem))
})
meRoutes.post('/earned/draw', async (c) => {
  const body = await parseBody(c, earnedDrawBody)
  return mutate(c, body, MONEY, (d, idem) => drawEarned(d, uid(c), body, meta(c), idem!))
})
meRoutes.post('/earned/prefs', async (c) => {
  const body = await parseBody(c, earnedPrefsBody)
  return mutate(c, body, OPTIONAL, (d, idem) => setEarnedPrefs(d, uid(c), body, meta(c), idem))
})
meRoutes.post('/shifts/complete', async (c) => {
  const body = await parseBody(c, shiftCompleteBody)
  return mutate(c, body, OPTIONAL, (d, idem) => completeShift(d, uid(c), body, meta(c), idem))
})
meRoutes.post('/shifts/preview-empty', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => previewEmptyShifts(d, uid(c), meta(c), idem))
})
meRoutes.post('/work/demo-rate', async (c) => {
  const body = await parseBody(c, demoRateBody)
  return mutate(c, body, OPTIONAL, (d, idem) => setDemoRate(d, uid(c), body, meta(c), idem))
})

meRoutes.post('/credit/apply', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => applyForCredit(d, uid(c), meta(c), idem))
})
meRoutes.post('/credit/draw', async (c) => {
  const body = await parseBody(c, creditDrawBody)
  return mutate(c, body, MONEY, (d, idem) => drawCredit(d, uid(c), body, meta(c), idem!))
})
meRoutes.post('/credit/repay', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, MONEY, (d, idem) => repayCredit(d, uid(c), meta(c), idem!))
})
meRoutes.post('/credit/settle', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, MONEY, (d, idem) => settleCredit(d, uid(c), meta(c), idem!))
})

meRoutes.post('/simulation/advance-month', async (c) => {
  const body = await parseBody(c, emptyBody)
  return mutate(c, body, OPTIONAL, (d, idem) => advanceMonth(d, uid(c), meta(c), idem))
})

meRoutes.post('/account/reset', async (c) => {
  const body = await parseBody(c, resetBody)
  return mutate(c, body, OPTIONAL, (d, idem) => resetDemo(d, uid(c), meta(c), idem))
})
meRoutes.get('/account/export', async (c) => {
  c.header('Content-Disposition', 'attachment; filename="kalo-demo-export.json"')
  return c.json(await exportAccount(deps(c), uid(c)))
})
meRoutes.post('/account/delete', async (c) => {
  const body = await parseBody(c, deleteAccountBody)
  const out = await deleteAccount(deps(c), uid(c), body.password, meta(c))
  return c.json({ result: out.result, message: out.message })
})

/** The person's own ledger self-check: cached balances == sum of postings, every entry balanced. */
meRoutes.get('/ledger/check', async (c) => {
  const d = deps(c)
  return c.json(await ledgerCheck(d.db, d.now(), uid(c)))
})
