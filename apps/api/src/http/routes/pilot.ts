import { Hono } from 'hono'
import { employerIdBody, employerUpsertBody, shiftCsvBody } from '@kalo/shared'
import { listEmployers, loadPilotOverview, syncSampleShifts, uploadShiftCsv, upsertEmployer } from '../../domain/services/employer'
import type { AppEnv } from '../../env'
import { requireAuth } from '../middleware/auth'
import { deps, meta, mutate } from '../middleware/idempotency'
import { rateLimit } from '../middleware/rateLimit'
import { parseBody } from '../middleware/validate'

/** Simulated Employer Pilot Portal. Any signed-in demo user can open it for founder walkthroughs. */
export const pilotRoutes = new Hono<AppEnv>()

pilotRoutes.use('*', requireAuth, rateLimit('api'))

const OPTIONAL = { required: false } as const
const uid = (c: { get(k: 'auth'): { userId: string } }) => c.get('auth').userId

pilotRoutes.get('/employers', async (c) => c.json(await listEmployers(deps(c))))

pilotRoutes.get('/overview', async (c) => {
  const employerId = c.req.query('employerId')
  return c.json(await loadPilotOverview(deps(c), uid(c), employerId))
})

pilotRoutes.get('/payday.csv', async (c) => {
  const overview = await loadPilotOverview(deps(c), uid(c), c.req.query('employerId'))
  c.header('Content-Type', 'text/csv; charset=utf-8')
  c.header('Content-Disposition', `attachment; filename="${overview.payday.filename}"`)
  return c.body(overview.payday.csv)
})

pilotRoutes.post('/employers', async (c) => {
  const body = await parseBody(c, employerUpsertBody)
  return mutate(c, body, OPTIONAL, (d, idem) => upsertEmployer(d, uid(c), body, meta(c), idem))
})

pilotRoutes.post('/shifts/sync', async (c) => {
  const body = await parseBody(c, employerIdBody)
  return mutate(c, body, OPTIONAL, (d, idem) => syncSampleShifts(d, uid(c), body, meta(c), idem))
})

pilotRoutes.post('/shifts/csv', async (c) => {
  const body = await parseBody(c, shiftCsvBody)
  return mutate(c, body, OPTIONAL, (d, idem) => uploadShiftCsv(d, uid(c), body, meta(c), idem))
})
