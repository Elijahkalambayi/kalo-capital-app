import type { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'

/**
 * Transactional outbox. A provider call is recorded in the SAME batch as the
 * business change that requires it, so we can never "change state but forget
 * to call the provider" or vice versa. The dispatcher delivers each message
 * at least once; the message's idempotency key is forwarded to the provider so
 * at-least-once delivery has exactly-once effect.
 */
export type OutboxTopic =
  'payments.submit' | 'accounts.open' | 'investments.place' | 'lending.originate' | 'lending.repayment' | 'notifications.send' | 'sandbox.webhook'

export const OUTBOX_MAX_ATTEMPTS = 8
export const OUTBOX_LOCK_MS = 60_000
const BASE_DELAY_MS = 30_000
const MAX_DELAY_MS = 60 * 60_000

/** Exponential backoff with +/-20% jitter: 30s, 60s, 2m, 4m ... capped at 1h. */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  const exp = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1))
  return Math.round(exp * (0.8 + 0.4 * random()))
}

export interface OutboxMessageSpec {
  topic: OutboxTopic
  payload: Record<string, unknown>
  /** Forwarded to the provider; must be stable for the logical operation. */
  idempotencyKey: string
  now: number
  delayMs?: number
}

export function enqueue(batch: Batch, spec: OutboxMessageSpec): string {
  const id = newId('obx')
  batch.add(
    `INSERT INTO outbox (id, topic, payload, idempotency_key, status, attempts, next_attempt_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?)`,
    id,
    spec.topic,
    JSON.stringify(spec.payload),
    spec.idempotencyKey,
    spec.now + (spec.delayMs ?? 0),
    spec.now,
    spec.now,
  )
  return id
}

export interface OutboxRow {
  id: string
  topic: OutboxTopic
  payload: string
  idempotency_key: string
  status: 'pending' | 'processing' | 'done' | 'dead'
  attempts: number
  next_attempt_at: number
  locked_until: number | null
  last_error: string | null
}

/** Statement that marks a message delivered; include it in the batch that applies the result. */
export function markDoneSql(): string {
  return "UPDATE outbox SET status = 'done', locked_until = NULL, last_error = NULL, updated_at = ? WHERE id = ?"
}
