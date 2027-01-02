import type { PaymentStatus } from '@kalo/shared'
import { formatMoney } from '@kalo/shared'
import { Batch, PaymentTransitionConflict } from '../../infra/db'
import type { Deps } from '../deps'
import { externalAccount, postEntry, systemAccount, transfer, userAccount } from '../ledger/ledger'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from '../services/journal'
import type { PaymentRow } from '../services/snapshot'
import { canTransition } from './stateMachine'

export type TransitionSource = 'api' | 'provider_response' | 'webhook' | 'reconciliation' | 'admin' | 'outbox'

export interface TransitionRequest {
  paymentId: string
  to: PaymentStatus
  source: TransitionSource
  externalRef?: string | null
  reason?: string | null
  /** Extra statements committed atomically with the transition (e.g. outbox "done"). */
  extra?: (batch: Batch) => void
}

export type TransitionOutcome =
  | { changed: true; payment: PaymentRow }
  | { changed: false; payment: PaymentRow; reason: 'already_in_state' | 'not_allowed' | 'lost_race' | 'insufficient_funds' }

/**
 * Applies a payment status change and its ledger effect in ONE atomic batch.
 * Safe to call any number of times, from any source (API, provider response,
 * webhook, reconciliation): the status compare-and-swap guarantees the ledger
 * effect happens exactly once.
 */
export async function applyPaymentTransition(deps: Deps, req: TransitionRequest): Promise<TransitionOutcome> {
  const payment = await deps.db.prepare('SELECT * FROM payments WHERE id = ?').bind(req.paymentId).first<PaymentRow>()
  if (!payment) throw new Error(`payment ${req.paymentId} not found`)
  if (payment.status === req.to) return { changed: false, payment, reason: 'already_in_state' }
  if (!canTransition(payment.status, req.to)) return { changed: false, payment, reason: 'not_allowed' }

  const now = deps.now()
  const user = await deps.db.prepare('SELECT sim_month FROM users WHERE id = ?').bind(payment.user_id).first<{ sim_month: number }>()
  const month = user?.sim_month ?? 0
  const batch = new Batch(deps.db)
  const cur = payment.currency
  const wallet = userAccount(payment.user_id, 'wallet', cur)
  const external = externalAccount(payment.provider, cur)
  const inFlight = systemAccount('payouts_in_flight', cur)
  const activity = new ActivityWriter(batch, payment.user_id, now, cur)
  const amountText = formatMoney(payment.amount, cur)

  // Compare-and-swap on status: if someone else moved it first, 'invalid' trips the CHECK and rolls back everything.
  batch.add(
    `UPDATE payments SET
       status = CASE WHEN status = ? THEN ? ELSE 'invalid' END,
       external_ref = COALESCE(?, external_ref),
       failure_reason = COALESCE(?, failure_reason),
       settled_at = CASE WHEN ? = 'settled' THEN ? ELSE settled_at END,
       updated_at = ?
     WHERE id = ?`,
    payment.status,
    req.to,
    req.externalRef ?? null,
    req.reason ?? null,
    req.to,
    now,
    now,
    payment.id,
  )
  batch.add(
    'INSERT INTO payment_events (payment_id, from_status, to_status, source, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    payment.id,
    payment.status,
    req.to,
    req.source,
    req.reason ?? null,
    now,
  )
  const ref = {
    userId: payment.user_id,
    currency: cur,
    simMonth: month,
    paymentId: payment.id,
    provider: payment.provider,
    externalRef: req.externalRef ?? payment.external_ref,
    now,
  }

  if (payment.direction === 'inbound') {
    if (req.to === 'settled') {
      const entry = postEntry(batch, {
        ...ref,
        kind: 'deposit',
        description: `Test deposit ${amountText}`,
        postings: transfer(external, wallet, payment.amount),
      })
      batch.add('INSERT OR IGNORE INTO saving_months (user_id, month) VALUES (?, ?)', payment.user_id, month)
      activity.add(month, 'deposit', 'Added test money', `${amountText} from the demo money service`, payment.amount, entry)
      enqueueNotification(batch, payment, 'deposit_settled', 'Test money added', `${amountText} is in your wallet.`, now)
    } else if (req.to === 'failed') {
      activity.add(month, 'deposit', 'Deposit failed', req.reason ?? 'The provider declined the test deposit.', null)
      enqueueNotification(batch, payment, 'deposit_failed', 'Deposit failed', `Your ${amountText} test deposit did not go through.`, now)
    } else if (req.to === 'reversed') {
      const entry = postEntry(batch, {
        ...ref,
        kind: 'deposit_reversal',
        description: `Deposit reversed ${amountText}`,
        postings: transfer(wallet, external, payment.amount),
      })
      activity.add(month, 'deposit', 'Deposit reversed', req.reason ?? 'The provider recalled this test deposit.', -payment.amount, entry)
    }
  } else {
    if (req.to === 'settled') {
      postEntry(batch, {
        ...ref,
        kind: 'withdrawal_settle',
        description: `Withdrawal paid out ${amountText}`,
        postings: transfer(inFlight, external, payment.amount),
      })
      enqueueNotification(batch, payment, 'withdrawal_settled', 'Withdrawal sent', `${amountText} test money has left your wallet.`, now)
    } else if (req.to === 'failed') {
      const entry = postEntry(batch, {
        ...ref,
        kind: 'withdrawal_release',
        description: `Withdrawal failed, funds returned ${amountText}`,
        postings: transfer(inFlight, wallet, payment.amount),
      })
      activity.add(
        month,
        'withdraw_returned',
        'Withdrawal returned',
        req.reason ?? 'The provider could not send it, so the money is back in your wallet.',
        payment.amount,
        entry,
      )
    } else if (req.to === 'reversed') {
      const entry = postEntry(batch, {
        ...ref,
        kind: 'withdrawal_reversal',
        description: `Withdrawal returned by provider ${amountText}`,
        postings: transfer(external, wallet, payment.amount),
      })
      activity.add(month, 'withdraw_returned', 'Withdrawal bounced back', req.reason ?? 'The receiving account returned the payment.', payment.amount, entry)
    }
  }
  // Wallet changed: bump the person's version so in-flight user decisions re-check their balance.
  if (req.to !== 'processing') batch.add('UPDATE users SET version = version + 1 WHERE id = ?', payment.user_id)
  audit(batch, {
    actorType: req.source === 'webhook' ? 'provider' : 'system',
    action: `payment.${req.to}`,
    target: payment.id,
    detail: { from: payment.status, source: req.source },
    now,
  })
  req.extra?.(batch)

  try {
    await batch.commit()
  } catch (err) {
    if (err instanceof PaymentTransitionConflict) {
      const fresh = (await deps.db.prepare('SELECT * FROM payments WHERE id = ?').bind(payment.id).first<PaymentRow>()) ?? payment
      return { changed: false, payment: fresh, reason: fresh.status === req.to ? 'already_in_state' : 'lost_race' }
    }
    if (err instanceof Error && 'code' in err && (err as { code: string }).code === 'insufficient_funds')
      return { changed: false, payment, reason: 'insufficient_funds' }
    throw err
  }
  const updated = (await deps.db.prepare('SELECT * FROM payments WHERE id = ?').bind(payment.id).first<PaymentRow>()) ?? payment
  return { changed: true, payment: updated }
}

function enqueueNotification(batch: Batch, payment: PaymentRow, template: string, title: string, body: string, now: number) {
  enqueue(batch, {
    topic: 'notifications.send',
    payload: { userId: payment.user_id, channel: 'in_app', template, title, body },
    idempotencyKey: `notify:${payment.id}:${template}`,
    now,
  })
}
