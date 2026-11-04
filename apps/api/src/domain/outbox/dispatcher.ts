import { Batch } from '../../infra/db'
import { providersByName, activeProviders } from '../../adapters/registry'
import { sandboxProviderEvent, signSandboxPayload, SANDBOX_SIGNATURE_HEADER } from '../../adapters/sandbox'
import type { Deps } from '../deps'
import { ProviderNotConfiguredError, ProviderRejectedError, ProviderUnavailableError } from '../ports/errors'
import { applyPaymentTransition } from '../payments/transitions'
import type { PaymentRow } from '../services/snapshot'
import { processWebhook } from '../webhooks/process'
import type { OutboxRow } from './outbox'
import { OUTBOX_LOCK_MS, OUTBOX_MAX_ATTEMPTS, backoffMs, markDoneSql } from './outbox'

export type DispatchResult = 'done' | 'retry' | 'dead' | 'skipped'

/** Claims a due message (or one whose lock expired) so concurrent dispatchers never double-send. */
async function claim(deps: Deps, id: string): Promise<OutboxRow | null> {
  const now = deps.now()
  const res = await deps.db
    .prepare(
      `UPDATE outbox SET status = 'processing', attempts = attempts + 1, locked_until = ?, updated_at = ?
       WHERE id = ? AND ((status = 'pending' AND next_attempt_at <= ?) OR (status = 'processing' AND locked_until < ?))`,
    )
    .bind(now + OUTBOX_LOCK_MS, now, id, now, now)
    .run()
  if ((res.meta.changes ?? 0) !== 1) return null
  return deps.db.prepare('SELECT * FROM outbox WHERE id = ?').bind(id).first<OutboxRow>()
}

export async function dispatchById(deps: Deps, id: string): Promise<DispatchResult> {
  const msg = await claim(deps, id)
  if (!msg) return 'skipped'
  try {
    await handle(deps, msg)
    await deps.db.prepare(markDoneSql()).bind(deps.now(), msg.id).run()
    return 'done'
  } catch (err) {
    const permanent = err instanceof ProviderRejectedError || err instanceof ProviderNotConfiguredError
    const message = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 500)
    const exhausted = msg.attempts >= OUTBOX_MAX_ATTEMPTS
    if (permanent || exhausted) {
      await onDead(deps, msg, permanent ? message : `Gave up after ${msg.attempts} attempts: ${message}`)
      await deps.db
        .prepare("UPDATE outbox SET status = 'dead', locked_until = NULL, last_error = ?, updated_at = ? WHERE id = ?")
        .bind(message, deps.now(), msg.id)
        .run()
      return 'dead'
    }
    await deps.db
      .prepare("UPDATE outbox SET status = 'pending', locked_until = NULL, last_error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?")
      .bind(message, deps.now() + backoffMs(msg.attempts), deps.now(), msg.id)
      .run()
    return 'retry'
  }
}

/** Delivers due messages. Called by the cron trigger every minute and inline after requests. */
export async function dispatchDue(deps: Deps, limit = 25): Promise<Record<DispatchResult, number>> {
  const now = deps.now()
  const { results } = await deps.db
    .prepare(
      `SELECT id FROM outbox WHERE (status = 'pending' AND next_attempt_at <= ?) OR (status = 'processing' AND locked_until < ?)
       ORDER BY next_attempt_at LIMIT ?`,
    )
    .bind(now, now, limit)
    .all<{ id: string }>()
  const tally: Record<DispatchResult, number> = { done: 0, retry: 0, dead: 0, skipped: 0 }
  for (const { id } of results) tally[await dispatchById(deps, id)]++
  return tally
}

type Payload = Record<string, unknown>
const str = (p: Payload, k: string) => String(p[k] ?? '')
const num = (p: Payload, k: string) => Number(p[k] ?? 0)

async function handle(deps: Deps, msg: OutboxRow): Promise<void> {
  const p = JSON.parse(msg.payload) as Payload
  const provider = typeof p.provider === 'string' ? providersByName(deps, p.provider) : activeProviders(deps)
  switch (msg.topic) {
    case 'payments.submit':
      return submitPayment(deps, str(p, 'paymentId'), msg.idempotency_key)
    case 'accounts.open': {
      const res = await provider.accounts.openAccount({
        userId: str(p, 'userId'),
        currency: 'GBP',
        name: str(p, 'name'),
        idempotencyKey: msg.idempotency_key,
      })
      await deps.db
        .prepare('INSERT OR IGNORE INTO provider_accounts (user_id, provider, currency, external_account_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(str(p, 'userId'), provider.name, 'GBP', res.externalAccountId, res.status, deps.now())
        .run()
      return
    }
    case 'investments.place': {
      const res = await provider.investments.placeOrder({
        investmentId: str(p, 'investmentId'),
        userId: str(p, 'userId'),
        opportunityId: str(p, 'opportunityId'),
        amount: num(p, 'amount'),
        currency: 'GBP',
        idempotencyKey: msg.idempotency_key,
      })
      await deps.db.prepare('UPDATE investments SET provider_ref = ? WHERE id = ?').bind(res.reference, str(p, 'investmentId')).run()
      return
    }
    case 'lending.originate': {
      const res = await provider.lending.originateDrawdown({
        drawdownId: str(p, 'drawdownId'),
        userId: str(p, 'userId'),
        principal: num(p, 'principal'),
        currency: 'GBP',
        term: num(p, 'term'),
        aprBps: num(p, 'aprBps'),
        idempotencyKey: msg.idempotency_key,
      })
      await deps.db.prepare('UPDATE drawdowns SET provider_ref = ? WHERE id = ?').bind(res.reference, str(p, 'drawdownId')).run()
      return
    }
    case 'lending.repayment': {
      await provider.lending.recordRepayment({
        drawdownId: str(p, 'drawdownId'),
        reference: str(p, 'reference'),
        amount: num(p, 'amount'),
        currency: 'GBP',
        idempotencyKey: msg.idempotency_key,
      })
      return
    }
    case 'notifications.send': {
      await provider.notifications.send({
        userId: str(p, 'userId'),
        channel: 'in_app',
        template: str(p, 'template'),
        title: str(p, 'title'),
        body: str(p, 'body'),
        idempotencyKey: msg.idempotency_key,
      })
      return
    }
    case 'sandbox.webhook': {
      // Simulates the sandbox "bank" calling our public webhook endpoint, through the real verification path.
      const body = await sandboxProviderEvent(deps, str(p, 'externalRef'), p.outcome === 'failed' ? 'failed' : 'settled')
      if (!body) return
      const headers = new Headers({
        [SANDBOX_SIGNATURE_HEADER]: await signSandboxPayload(deps.env.SANDBOX_WEBHOOK_SECRET ?? '', body, Math.floor(deps.now() / 1000)),
      })
      await processWebhook(deps, 'sandbox', headers, body)
      return
    }
  }
}

/** Calls the provider for a pending payment and applies the answer. */
async function submitPayment(deps: Deps, paymentId: string, idempotencyKey: string): Promise<void> {
  const payment = await deps.db.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first<PaymentRow>()
  if (!payment || payment.status !== 'pending') return // already resolved (e.g. by a webhook)
  const provider = providersByName(deps, payment.provider)
  const instruction = { clientReference: payment.id, userId: payment.user_id, amount: payment.amount, currency: payment.currency, idempotencyKey }
  try {
    const res = payment.direction === 'inbound' ? await provider.payments.createCollection(instruction) : await provider.payments.createPayout(instruction)
    await applyPaymentTransition(deps, {
      paymentId,
      to: res.status,
      source: 'provider_response',
      externalRef: res.externalRef,
      reason: res.failureReason ?? null,
    })
  } catch (err) {
    if (err instanceof ProviderRejectedError) {
      await applyPaymentTransition(deps, { paymentId, to: 'failed', source: 'provider_response', reason: err.message })
      return
    }
    if (err instanceof ProviderUnavailableError) throw err
    throw err
  }
}

/** A message that can never be delivered: make sure money is not left stranded. */
async function onDead(deps: Deps, msg: OutboxRow, reason: string): Promise<void> {
  if (msg.topic !== 'payments.submit') return
  const p = JSON.parse(msg.payload) as Payload
  const paymentId = str(p, 'paymentId')
  const payment = await deps.db.prepare('SELECT status FROM payments WHERE id = ?').bind(paymentId).first<{ status: string }>()
  if (payment?.status === 'pending')
    await applyPaymentTransition(deps, { paymentId, to: 'failed', source: 'outbox', reason: `The provider could not be reached. ${reason}`.slice(0, 300) })
}

/**
 * Polling fallback: payments stuck in `processing` (e.g. a lost webhook) are
 * checked against the provider directly.
 */
export async function pollStuckPayments(deps: Deps, olderThanMs = 10 * 60_000, limit = 25): Promise<number> {
  const { results } = await deps.db
    .prepare("SELECT * FROM payments WHERE status = 'processing' AND updated_at < ? AND external_ref IS NOT NULL LIMIT ?")
    .bind(deps.now() - olderThanMs, limit)
    .all<PaymentRow>()
  let resolved = 0
  for (const payment of results) {
    try {
      const line = await providersByName(deps, payment.provider).payments.getPayment(payment.external_ref ?? '')
      if (line && (line.status === 'settled' || line.status === 'failed')) {
        const r = await applyPaymentTransition(deps, { paymentId: payment.id, to: line.status, source: 'reconciliation' })
        if (r.changed) resolved++
      }
    } catch {
      // Provider unavailable: try again next run.
    }
  }
  return resolved
}

export { Batch }
