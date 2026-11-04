import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { signSandboxPayload, SANDBOX_SIGNATURE_HEADER, sandboxProviderEvent } from '../src/adapters/sandbox'
import { backoffMs, OUTBOX_MAX_ATTEMPTS } from '../src/domain/outbox/outbox'
import { dispatchDue, pollStuckPayments } from '../src/domain/outbox/dispatcher'
import { canTransition, PAYMENT_TRANSITIONS } from '../src/domain/payments/stateMachine'
import { reconcile } from '../src/domain/reconciliation/reconcile'
import { app, Client, globalPostingSum, testDeps } from './helpers'

const WEBHOOK_MODE = { SANDBOX_SETTLEMENT: 'webhook' } as const
const later = (ms: number) => () => Date.now() + ms

async function postWebhook(body: string, signature?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (signature !== undefined) headers[SANDBOX_SIGNATURE_HEADER] = signature
  return app.request('/webhooks/sandbox', { method: 'POST', headers, body }, env)
}
const sign = (body: string, at = Date.now()) => signSandboxPayload(env.SANDBOX_WEBHOOK_SECRET, body, Math.floor(at / 1000))
const paymentRow = (id: string) => env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(id).first<any>()

describe('payment state machine', () => {
  it('only allows forward transitions', () => {
    expect(canTransition('pending', 'settled')).toBe(true)
    expect(canTransition('settled', 'reversed')).toBe(true)
    expect(canTransition('settled', 'failed')).toBe(false)
    expect(canTransition('failed', 'settled')).toBe(false)
    expect(PAYMENT_TRANSITIONS.reversed).toEqual([])
  })
})

describe('asynchronous settlement via signed webhooks', () => {
  it('settles a deposit only when the signed webhook arrives', async () => {
    const c = new Client(WEBHOOK_MODE)
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 2000, currency: 'GBP' })
    expect(r.status).toBe(202)
    expect(r.json.result.payment.status).toBe('processing')
    expect(r.json.state.balances.wallet).toBe(10000) // not credited yet
    expect(r.json.state.pendingPayments).toHaveLength(1)

    // The sandbox "bank" fires its webhook 2s later; delivered through the real verification path.
    await dispatchDue(testDeps(WEBHOOK_MODE, later(5_000)), 100)
    const s = await c.state()
    expect(s.balances.wallet).toBe(12000)
    expect((await paymentRow(r.json.result.payment.id)).status).toBe('settled')
  })

  it('reserves withdrawals while processing and releases them if the payout fails', async () => {
    const c = new Client(WEBHOOK_MODE)
    await c.onboard()
    const r = await c.money('/v1/me/wallet/withdrawals', { amount: 6000, currency: 'GBP' })
    expect(r.status).toBe(202)
    expect(r.json.state.balances.wallet).toBe(4000) // reserved
    expect(r.json.state.balances.pendingWithdrawals).toBe(6000)
    // Cannot spend the reserved money twice.
    expect((await c.money('/v1/me/wallet/withdrawals', { amount: 5000, currency: 'GBP' })).status).toBe(422)

    const payment = await paymentRow(r.json.result.payment.id)
    const body = (await sandboxProviderEvent(testDeps(), payment.external_ref, 'failed', 'Account closed'))!
    const res = await postWebhook(body, await sign(body))
    expect(res.status).toBe(200)
    expect(((await res.json()) as any).processed).toBe(1)
    const s = await c.state()
    expect(s.balances.wallet).toBe(10000)
    expect(s.balances.pendingWithdrawals).toBe(0)
  })

  it('rejects bad, missing and stale signatures with 401 and changes nothing', async () => {
    const c = new Client(WEBHOOK_MODE)
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 3000, currency: 'GBP' })
    const payment = await paymentRow(r.json.result.payment.id)
    const body = (await sandboxProviderEvent(testDeps(), payment.external_ref, 'settled'))!
    expect((await postWebhook(body)).status).toBe(401)
    expect((await postWebhook(body, 't=1,v1=deadbeef')).status).toBe(401)
    expect((await postWebhook(body, await sign(body, Date.now() - 10 * 60_000))).status).toBe(401) // replayed old event
    const tampered = body.replace('"amount":3000', '"amount":300000')
    expect((await postWebhook(tampered, await sign(body))).status).toBe(401)
    expect((await c.state()).balances.wallet).toBe(10000)
    // The genuine, correctly signed event still goes through afterwards.
    expect((await postWebhook(body, await sign(body))).status).toBe(200)
    expect((await c.state()).balances.wallet).toBe(13000)
  })

  it('recovers a lost webhook by polling the provider for stuck payments', async () => {
    const c = new Client(WEBHOOK_MODE)
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 1800, currency: 'GBP' })
    const payment = await paymentRow(r.json.result.payment.id)
    await sandboxProviderEvent(testDeps(), payment.external_ref, 'settled') // bank settled; webhook never arrives
    expect(await pollStuckPayments(testDeps())).toBe(0) // too recent to chase yet
    expect(await pollStuckPayments(testDeps({}, later(11 * 60_000)))).toBeGreaterThanOrEqual(1)
    expect((await c.state()).balances.wallet).toBe(11800)
  })

  it('de-duplicates repeated events and ignores out-of-order ones', async () => {
    const c = new Client(WEBHOOK_MODE)
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 2500, currency: 'GBP' })
    const payment = await paymentRow(r.json.result.payment.id)
    const settled = (await sandboxProviderEvent(testDeps(), payment.external_ref, 'settled'))!
    const sig = await sign(settled)
    const results = await Promise.all([postWebhook(settled, sig), postWebhook(settled, sig), postWebhook(settled, sig)])
    expect(results.every((x) => x.status === 200)).toBe(true)
    expect((await c.state()).balances.wallet).toBe(12500) // credited once

    // A late "failed" for a settled payment is illegal: recorded as ignored, ledger untouched.
    const failed = JSON.stringify({ ...JSON.parse(settled), id: `evt_${payment.external_ref}_failed_late`, type: 'payment.failed' })
    const res = await postWebhook(failed, await sign(failed))
    expect(((await res.json()) as any).ignored).toBe(1)
    expect((await c.state()).balances.wallet).toBe(12500)
  })

  it('a reversal claws back a settled deposit', async () => {
    const c = new Client()
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 4000, currency: 'GBP' })
    expect(r.json.state.balances.wallet).toBe(14000)
    const payment = await paymentRow(r.json.result.payment.id)
    const body = (await sandboxProviderEvent(testDeps(), payment.external_ref, 'reversed', 'Recalled by sender'))!
    await postWebhook(body, await sign(body))
    expect((await c.state()).balances.wallet).toBe(10000)
    expect((await paymentRow(payment.id)).status).toBe('reversed')
    expect((await c.ledgerOk()).ok).toBe(true)
  })
})

describe('outbox: retries with backoff', () => {
  it('backoff grows exponentially with jitter and is capped', () => {
    expect(backoffMs(1, () => 0.5)).toBe(30_000)
    expect(backoffMs(2, () => 0.5)).toBe(60_000)
    expect(backoffMs(3, () => 0.5)).toBe(120_000)
    expect(backoffMs(30, () => 0.5)).toBe(3_600_000)
    expect(backoffMs(1, () => 0)).toBe(24_000)
    expect(backoffMs(1, () => 1)).toBe(36_000)
    expect(OUTBOX_MAX_ATTEMPTS).toBeGreaterThan(3)
  })

  it('a provider outage leaves the payment pending, then a retry settles it exactly once', async () => {
    const c = new Client()
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 6666, currency: 'GBP' })
    expect(r.status).toBe(202)
    expect(r.json.result.payment.status).toBe('pending')
    expect(r.json.state.balances.wallet).toBe(10000)
    const msg = await env.DB.prepare("SELECT * FROM outbox WHERE topic = 'payments.submit' AND payload LIKE ?")
      .bind(`%${r.json.result.payment.id}%`)
      .first<any>()
    expect(msg.status).toBe('pending')
    expect(msg.attempts).toBe(1)
    expect(msg.last_error).toMatch(/timeout/i)
    expect(msg.next_attempt_at).toBeGreaterThan(Date.now() + 20_000)

    // Nothing happens before the backoff elapses...
    await dispatchDue(testDeps(), 100)
    expect((await c.state()).balances.wallet).toBe(10000)
    // ...then the retry goes through, with the same provider idempotency key.
    await dispatchDue(testDeps({}, later(2 * 60_000)), 100)
    await dispatchDue(testDeps({}, later(10 * 60_000)), 100)
    expect((await c.state()).balances.wallet).toBe(16666)
    const sandboxRows = await env.DB.prepare('SELECT COUNT(*) c FROM sandbox_provider_transactions WHERE client_reference = ?')
      .bind(r.json.result.payment.id)
      .first('c')
    expect(sandboxRows).toBe(1)
    // Replaying the original request now reports the live status.
    const replay = await c.money(
      '/v1/me/wallet/deposits',
      { amount: 6666, currency: 'GBP' },
      (await env.DB.prepare('SELECT idempotency_key k FROM payments WHERE id = ?').bind(r.json.result.payment.id).first<{ k: string }>())!.k,
    )
    expect(replay.status).toBe(200)
    expect(replay.json.result.payment.status).toBe('settled')
  })
})

describe('reconciliation', () => {
  it('a clean book reconciles with matching safeguarded balances', async () => {
    const c = new Client()
    await c.onboard()
    await c.money('/v1/me/wallet/deposits', { amount: 1500, currency: 'GBP' })
    await c.money('/v1/me/wallet/withdrawals', { amount: 500, currency: 'GBP' })
    await dispatchDue(testDeps({}, later(60 * 60_000)), 500) // drain anything other tests left due
    const report = await reconcile(testDeps(), 'sandbox', 'test')
    expect(report.discrepancies).toEqual([])
    expect(report.status).toBe('ok')
    const gbp = report.safeguarding.find((s) => s.currency === 'GBP')!
    expect(gbp.ledger).toBe(gbp.provider)
    expect(await globalPostingSum()).toBe(0)
  })

  it('detects amount, status and missing-record mismatches against the provider statement', async () => {
    const c = new Client()
    await c.onboard()
    const a = await c.money('/v1/me/wallet/deposits', { amount: 1100, currency: 'GBP' })
    const b = await c.money('/v1/me/wallet/deposits', { amount: 1200, currency: 'GBP' })
    const pa = await paymentRow(a.json.result.payment.id)
    const pb = await paymentRow(b.json.result.payment.id)
    await env.DB.prepare('UPDATE sandbox_provider_transactions SET amount = 1199 WHERE id = ?').bind(pa.external_ref).run()
    await env.DB.prepare("UPDATE sandbox_provider_transactions SET status = 'failed' WHERE id = ?").bind(pb.external_ref).run()
    await env.DB.prepare(
      "INSERT INTO sandbox_provider_transactions (id, idempotency_key, kind, amount, currency, status, client_reference, created_at, updated_at) VALUES ('sbx_ghost', 'ghost-key', 'collection', 777, 'GBP', 'settled', 'pay_ghost', ?, ?)",
    )
      .bind(Date.now(), Date.now())
      .run()

    const report = await reconcile(testDeps(), 'sandbox', 'test')
    expect(report.status).toBe('discrepancies')
    const kinds = report.discrepancies.map((d) => `${d.kind}:${d.ref}`)
    expect(kinds).toEqual(expect.arrayContaining([`amount_mismatch:${pa.id}`, `status_mismatch:${pb.id}`, 'missing_in_ledger:sbx_ghost']))
    expect(report.discrepancies.some((d) => d.kind === 'safeguarding_mismatch')).toBe(true)
    const items = await env.DB.prepare('SELECT COUNT(*) c FROM reconciliation_items WHERE run_id = ?').bind(report.runId).first<number>('c')
    expect(items).toBe(report.discrepancies.length)

    // Restore so other suites see a clean provider.
    await env.DB.prepare('UPDATE sandbox_provider_transactions SET amount = 1100 WHERE id = ?').bind(pa.external_ref).run()
    await env.DB.prepare("UPDATE sandbox_provider_transactions SET status = 'settled' WHERE id = ?").bind(pb.external_ref).run()
    await env.DB.prepare("DELETE FROM sandbox_provider_transactions WHERE id = 'sbx_ghost'").run()
  })

  it('the admin endpoint runs reconciliation and the cron job does too', async () => {
    const res = await app.request(
      '/admin/reconciliation/run?provider=sandbox',
      { method: 'POST', headers: { Authorization: `Bearer ${env.ADMIN_TOKEN}` } },
      env,
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as any
    expect(body.runId).toBeTruthy()
    const { runScheduled } = await import('../src/index')
    const top = new Date()
    top.setUTCMinutes(0, 0, 0)
    await runScheduled(env, top.getTime())
    const run = await env.DB.prepare("SELECT trigger FROM reconciliation_runs WHERE trigger = 'cron' ORDER BY started_at DESC LIMIT 1").first<{
      trigger: string
    }>()
    expect(run?.trigger).toBe('cron')
  })
})
