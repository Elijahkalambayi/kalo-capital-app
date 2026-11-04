import type { PaymentStatus } from '@kalo/shared'
import { Batch } from '../../infra/db'
import { providersByName } from '../../adapters/registry'
import type { Deps } from '../deps'
import type { NormalizedWebhookEvent } from '../ports'
import { applyPaymentTransition } from '../payments/transitions'
import type { PaymentRow } from '../services/snapshot'
import { audit } from '../services/journal'

const EVENT_TO_STATUS: Record<NormalizedWebhookEvent['type'], PaymentStatus> = {
  'payment.processing': 'processing',
  'payment.settled': 'settled',
  'payment.failed': 'failed',
  'payment.reversed': 'reversed',
}

export interface WebhookOutcome {
  received: number
  duplicates: number
  processed: number
  ignored: number
}

/**
 * Inbound webhook pipeline: verify signature (adapter) -> de-duplicate by
 * (provider, event id) -> drive the same payment state machine the API uses.
 * Out-of-order or replayed events are harmless: illegal transitions are
 * recorded as `ignored` and never touch the ledger.
 */
export async function processWebhook(deps: Deps, providerName: string, headers: Headers, rawBody: string): Promise<WebhookOutcome> {
  const provider = providersByName(deps, providerName)
  const events = await provider.payments.parseWebhook(headers, rawBody) // throws WebhookVerificationError
  const outcome: WebhookOutcome = { received: events.length, duplicates: 0, processed: 0, ignored: 0 }

  for (const event of events) {
    const now = deps.now()
    const inserted = await deps.db
      .prepare(
        `INSERT INTO webhook_events (provider, event_id, type, payload, status, received_at) VALUES (?, ?, ?, ?, 'received', ?)
         ON CONFLICT(provider, event_id) DO NOTHING`,
      )
      .bind(providerName, event.eventId, event.type, JSON.stringify(event), now)
      .run()
    if ((inserted.meta.changes ?? 0) === 0) {
      // Seen before. Re-process only if the previous attempt did not finish.
      const prev = await deps.db
        .prepare('SELECT status FROM webhook_events WHERE provider = ? AND event_id = ?')
        .bind(providerName, event.eventId)
        .first<{ status: string }>()
      if (prev?.status !== 'received' && prev?.status !== 'failed') {
        outcome.duplicates++
        continue
      }
    }

    let status: 'processed' | 'ignored' | 'failed' = 'ignored'
    let detail: string
    try {
      const payment = await findPayment(deps.db, providerName, event)
      if (!payment) {
        detail = 'No matching payment.'
      } else if (event.amount !== undefined && event.amount !== payment.amount) {
        detail = `Amount mismatch: event ${event.amount}, payment ${payment.amount}. Flagged for reconciliation.`
      } else {
        const result = await applyPaymentTransition(deps, {
          paymentId: payment.id,
          to: EVENT_TO_STATUS[event.type],
          source: 'webhook',
          externalRef: event.externalRef,
          reason: event.reason ?? null,
        })
        if (result.changed) {
          status = 'processed'
          detail = `${payment.status} -> ${result.payment.status}`
        } else if (result.reason === 'insufficient_funds') {
          status = 'failed'
          detail = 'Reversal needs more money than the wallet holds; held for manual review.'
        } else {
          detail = `No change (${result.reason}).`
        }
      }
    } catch (err) {
      status = 'failed'
      detail = err instanceof Error ? err.message : 'error'
    }
    if (status === 'processed') outcome.processed++
    else if (status === 'ignored') outcome.ignored++
    const batch = new Batch(deps.db)
    batch.add(
      'UPDATE webhook_events SET status = ?, detail = ?, processed_at = ? WHERE provider = ? AND event_id = ?',
      status,
      detail.slice(0, 500),
      deps.now(),
      providerName,
      event.eventId,
    )
    audit(batch, {
      actorType: 'provider',
      actorId: providerName,
      action: `webhook.${status}`,
      target: event.eventId,
      detail: { type: event.type },
      now: deps.now(),
    })
    await batch.commit()
  }
  return outcome
}

async function findPayment(db: D1Database, provider: string, event: NormalizedWebhookEvent): Promise<PaymentRow | null> {
  const byRef = await db.prepare('SELECT * FROM payments WHERE provider = ? AND external_ref = ?').bind(provider, event.externalRef).first<PaymentRow>()
  if (byRef) return byRef
  // The webhook can beat our own processing of the provider response; fall back to our id.
  if (!event.clientReference) return null
  return db.prepare('SELECT * FROM payments WHERE provider = ? AND id = ?').bind(provider, event.clientReference).first<PaymentRow>()
}
