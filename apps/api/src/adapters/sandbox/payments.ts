import type { Currency } from '@kalo/shared'
import { isCurrency } from '@kalo/shared'
import { z } from 'zod'
import { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'
import { enqueue } from '../../domain/outbox/outbox'
import type { NormalizedWebhookEvent, PaymentInstruction, PaymentResult, PaymentsProvider, StatementLine } from '../../domain/ports'
import { ProviderUnavailableError, WebhookVerificationError } from '../../domain/ports/errors'
import { SANDBOX_MAGIC, sandboxSettlementMode, type SandboxContext } from './context'
import { SANDBOX_SIGNATURE_HEADER, verifySandboxSignature } from './webhookSignature'

/**
 * Test-money payments provider. It keeps its own "bank-side" book in
 * `sandbox_provider_transactions`, independent of our ledger, so
 * reconciliation compares two genuinely separate records.
 */
interface SandboxTxnRow {
  id: string
  idempotency_key: string
  kind: string
  amount: number
  currency: string
  status: string
  client_reference: string
}

const sandboxWebhookSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['payment.processing', 'payment.settled', 'payment.failed', 'payment.reversed']),
  created: z.number().int(),
  data: z.object({
    externalRef: z.string().min(1),
    clientReference: z.string().optional(),
    amount: z.number().int().optional(),
    currency: z.string().optional(),
    reason: z.string().optional(),
  }),
})

function toLine(row: SandboxTxnRow): StatementLine {
  return {
    externalRef: row.id,
    clientReference: row.client_reference,
    direction: row.kind === 'payout' ? 'outbound' : 'inbound',
    amount: row.amount,
    currency: (isCurrency(row.currency) ? row.currency : 'GBP') as Currency,
    status: row.status as StatementLine['status'],
  }
}

export class SandboxPaymentsProvider implements PaymentsProvider {
  constructor(private readonly ctx: SandboxContext) {}

  createCollection(input: PaymentInstruction): Promise<PaymentResult> {
    return this.create('collection', input)
  }

  createPayout(input: PaymentInstruction): Promise<PaymentResult> {
    return this.create('payout', input)
  }

  private async findByKey(key: string): Promise<SandboxTxnRow | null> {
    return this.ctx.db.prepare('SELECT * FROM sandbox_provider_transactions WHERE idempotency_key = ?').bind(key).first<SandboxTxnRow>()
  }

  private async create(kind: 'collection' | 'payout', input: PaymentInstruction): Promise<PaymentResult> {
    const { db } = this.ctx
    const now = this.ctx.now()
    const existing = await this.findByKey(input.idempotencyKey)
    if (existing && existing.status !== 'outage_once') return this.result(existing)

    if (input.amount === SANDBOX_MAGIC.flakyAmount && !existing) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO sandbox_provider_transactions (id, idempotency_key, kind, amount, currency, status, client_reference, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'outage_once', ?, ?, ?)`,
        )
        .bind(newId('sbx_txn'), input.idempotencyKey, kind, input.amount, input.currency, input.clientReference, now, now)
        .run()
      throw new ProviderUnavailableError('Sandbox simulated a timeout (magic amount £66.66). The request will be retried.')
    }

    const declined = input.amount === SANDBOX_MAGIC.declineAmount
    const status = declined ? 'failed' : sandboxSettlementMode(this.ctx) === 'webhook' ? 'processing' : 'settled'
    const batch = new Batch(db)
    if (existing) {
      batch.add('UPDATE sandbox_provider_transactions SET status = ?, updated_at = ? WHERE id = ?', status, now, existing.id)
    } else {
      batch.add(
        `INSERT INTO sandbox_provider_transactions (id, idempotency_key, kind, amount, currency, status, client_reference, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(idempotency_key) DO NOTHING`,
        newId('sbx_txn'),
        input.idempotencyKey,
        kind,
        input.amount,
        input.currency,
        status,
        input.clientReference,
        now,
        now,
      )
    }
    await batch.commit()
    const row = await this.findByKey(input.idempotencyKey)
    if (!row) throw new ProviderUnavailableError('Sandbox lost the transaction.')
    if (row.status === 'processing') {
      // Simulate the provider finishing asynchronously and calling our webhook.
      const hook = new Batch(db)
      enqueue(hook, {
        topic: 'sandbox.webhook',
        payload: { externalRef: row.id, outcome: 'settled' },
        idempotencyKey: `sandbox-webhook:${row.id}:settled`,
        now,
        delayMs: 2_000,
      })
      await hook.commit().catch(() => undefined) // duplicate key = already scheduled
    }
    return this.result(row)
  }

  private result(row: SandboxTxnRow): PaymentResult {
    if (row.status === 'failed') return { externalRef: row.id, status: 'failed', failureReason: 'Declined by the sandbox (magic amount £13.13).' }
    if (row.status === 'settled' || row.status === 'reversed') return { externalRef: row.id, status: 'settled' }
    return { externalRef: row.id, status: 'processing' }
  }

  async getPayment(externalRef: string): Promise<StatementLine | null> {
    const row = await this.ctx.db.prepare('SELECT * FROM sandbox_provider_transactions WHERE id = ?').bind(externalRef).first<SandboxTxnRow>()
    return row && (row.kind === 'collection' || row.kind === 'payout') ? toLine(row) : null
  }

  async listTransactions(options: { since: number; currency?: Currency }): Promise<StatementLine[]> {
    const { results } = await this.ctx.db
      .prepare(
        `SELECT * FROM sandbox_provider_transactions
         WHERE kind IN ('collection', 'payout') AND status IN ('processing', 'settled', 'failed', 'reversed')
           AND created_at >= ? AND (? IS NULL OR currency = ?)
         ORDER BY created_at`,
      )
      .bind(options.since, options.currency ?? null, options.currency ?? null)
      .all<SandboxTxnRow>()
    return results.map(toLine)
  }

  async parseWebhook(headers: Headers, rawBody: string): Promise<NormalizedWebhookEvent[]> {
    await verifySandboxSignature(this.ctx.env.SANDBOX_WEBHOOK_SECRET, headers.get(SANDBOX_SIGNATURE_HEADER), rawBody, this.ctx.now())
    let json: unknown
    try {
      json = JSON.parse(rawBody)
    } catch {
      throw new WebhookVerificationError('Body is not JSON.')
    }
    const parsed = sandboxWebhookSchema.safeParse(json)
    if (!parsed.success) throw new WebhookVerificationError('Unrecognised webhook payload.')
    const e = parsed.data
    return [
      {
        eventId: e.id,
        type: e.type,
        externalRef: e.data.externalRef,
        clientReference: e.data.clientReference,
        amount: e.data.amount,
        currency: e.data.currency && isCurrency(e.data.currency) ? e.data.currency : undefined,
        reason: e.data.reason,
        occurredAt: e.created * 1000,
      },
    ]
  }
}

/**
 * Sandbox-side helper: move a provider transaction to a new status and build
 * the webhook body the "provider" would send. Used by the simulated async
 * settlement and by tests (e.g. to simulate a chargeback/reversal).
 */
export async function sandboxProviderEvent(
  ctx: SandboxContext,
  externalRef: string,
  outcome: 'settled' | 'failed' | 'reversed',
  reason?: string,
): Promise<string | null> {
  const now = ctx.now()
  const row = await ctx.db.prepare('SELECT * FROM sandbox_provider_transactions WHERE id = ?').bind(externalRef).first<SandboxTxnRow>()
  if (!row) return null
  // The simulated bank obeys its own state machine: a final transaction never
  // flips (e.g. a scheduled settlement arriving after the payout already failed).
  const from = outcome === 'reversed' ? 'settled' : 'processing'
  const moved = await ctx.db
    .prepare('UPDATE sandbox_provider_transactions SET status = ?, updated_at = ? WHERE id = ? AND status = ?')
    .bind(outcome, now, externalRef, from)
    .run()
  if ((moved.meta.changes ?? 0) === 0) return null
  return JSON.stringify({
    id: `evt_${externalRef}_${outcome}`,
    type: `payment.${outcome}`,
    created: Math.floor(now / 1000),
    data: { externalRef, clientReference: row.client_reference, amount: row.amount, currency: row.currency, reason },
  })
}
