import { Hono } from 'hono'
import { KNOWN_PROVIDERS, activeProviders } from '../../adapters/registry'
import { dispatchDue, pollStuckPayments } from '../../domain/outbox/dispatcher'
import { WebhookVerificationError } from '../../domain/ports/errors'
import { ledgerCheck, reconcile } from '../../domain/reconciliation/reconcile'
import { processWebhook } from '../../domain/webhooks/process'
import type { AppEnv } from '../../env'
import { moneyProviderMode } from '../../env'
import { AppError, notFound } from '../errors'
import { requireAdmin } from '../middleware/auth'
import { deps } from '../middleware/idempotency'
import { rateLimit } from '../middleware/rateLimit'

export const systemRoutes = new Hono<AppEnv>()

systemRoutes.get('/health', async (c) => {
  const d = deps(c)
  const started = Date.now()
  await d.db.prepare('SELECT 1').first()
  return c.json({
    ok: true,
    service: 'kalo-capital-api',
    environment: c.env.ENVIRONMENT ?? 'development',
    provider: moneyProviderMode(c.env),
    dbMs: Date.now() - started,
  })
})

systemRoutes.get('/v1/meta', (c) => {
  const p = activeProviders(deps(c))
  return c.json({
    provider: { mode: p.name, label: p.label },
    prototype: true,
    notice: 'Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered.',
  })
})

/** Provider webhooks: signature verified by the adapter over the RAW body; de-duplicated by event id. */
systemRoutes.post('/webhooks/:provider', rateLimit('api'), async (c) => {
  const provider = c.req.param('provider')
  if (!(KNOWN_PROVIDERS as readonly string[]).includes(provider)) throw notFound('Webhook endpoint')
  const raw = await c.req.text()
  try {
    return c.json(await processWebhook(deps(c), provider, c.req.raw.headers, raw))
  } catch (err) {
    if (err instanceof WebhookVerificationError) throw new AppError('unauthorized', 'Webhook signature verification failed.')
    throw err
  }
})

const admin = new Hono<AppEnv>()
admin.use('*', requireAdmin)
admin.post('/reconciliation/run', async (c) => {
  const provider = c.req.query('provider') ?? moneyProviderMode(c.env)
  if (!(KNOWN_PROVIDERS as readonly string[]).includes(provider)) throw notFound('Provider')
  return c.json(await reconcile(deps(c), provider, 'admin'))
})
admin.get('/reconciliation/runs/:id', async (c) => {
  const db = deps(c).db
  const run = await db.prepare('SELECT * FROM reconciliation_runs WHERE id = ?').bind(c.req.param('id')).first()
  if (!run) throw notFound('Run')
  const { results } = await db
    .prepare('SELECT kind, ref, expected, actual, detail FROM reconciliation_items WHERE run_id = ? ORDER BY id')
    .bind(c.req.param('id'))
    .all()
  return c.json({ run, items: results })
})
admin.get('/ledger/check', async (c) => {
  const d = deps(c)
  return c.json(await ledgerCheck(d.db, d.now()))
})
admin.post('/outbox/dispatch', async (c) => {
  const d = deps(c)
  return c.json({ dispatched: await dispatchDue(d, 50), polled: await pollStuckPayments(d) })
})
admin.get('/outbox/dead', async (c) => {
  const { results } = await deps(c)
    .db.prepare("SELECT id, topic, attempts, last_error, created_at FROM outbox WHERE status = 'dead' ORDER BY created_at DESC LIMIT 100")
    .all()
  return c.json({ dead: results })
})
systemRoutes.route('/admin', admin)
