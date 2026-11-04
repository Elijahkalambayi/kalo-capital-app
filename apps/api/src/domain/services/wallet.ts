import type { MoneyMovementBody, PaymentDTO } from '@kalo/shared'
import { LIMITS, formatMoney } from '@kalo/shared'
import { AppError, insufficientFunds, invalidState } from '../../http/errors'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { postEntry, systemAccount, transfer, userAccount } from '../ledger/ledger'
import { dispatchById } from '../outbox/dispatcher'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { liveProviders } from './providers'
import type { PaymentRow, UserSnapshot } from './snapshot'
import { pendingDeposits } from './snapshot'
import { toPaymentDTO } from './stateView'

export interface PaymentResultBody {
  payment: PaymentDTO
}

function assertCurrency(snap: UserSnapshot, currency: string) {
  if (currency !== snap.user.currency)
    throw new AppError('validation_failed', `Only ${snap.user.currency} is enabled for this account.`, { fields: { currency: 'Unsupported currency.' } })
}

/**
 * Creates a payment in `pending`, records the provider instruction in the
 * outbox in the same transaction, then submits it right away. If the provider
 * is down the payment stays pending (HTTP 202) and the outbox retries with
 * backoff; the money is never lost or double-moved.
 */
async function createPayment(
  deps: Deps,
  userId: string,
  direction: 'inbound' | 'outbound',
  body: MoneyMovementBody,
  meta: RequestMeta,
  idem: IdempotencyContext,
): Promise<MutationOutcome<PaymentResultBody>> {
  const providers = liveProviders(deps)
  const paymentId = newId('pay')
  let outboxId = ''
  const outcome = await runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<PaymentResultBody> => {
    const u = snap.user
    if (u.onboarded !== 1) throw invalidState('Finish onboarding before moving test money.')
    assertCurrency(snap, body.currency)
    const cur = u.currency
    const amount = body.amount
    if (direction === 'inbound') {
      if (amount < LIMITS.minDeposit) throw new AppError('limit_exceeded', `The minimum deposit is ${formatMoney(LIMITS.minDeposit, cur)}.`)
      if (amount > LIMITS.maxDeposit) throw new AppError('limit_exceeded', `The maximum single deposit is ${formatMoney(LIMITS.maxDeposit, cur)}.`)
      // Cap is checked against settled + in-flight deposits so parallel deposits cannot exceed it.
      if (snap.balances.wallet + pendingDeposits(snap) + amount > LIMITS.maxWallet)
        throw new AppError('limit_exceeded', `Your wallet can hold up to ${formatMoney(LIMITS.maxWallet, cur)} of test money.`)
    } else {
      if (amount < LIMITS.minWithdrawal) throw new AppError('limit_exceeded', `The minimum withdrawal is ${formatMoney(LIMITS.minWithdrawal, cur)}.`)
      if (amount > snap.balances.wallet) throw insufficientFunds(`You have ${formatMoney(snap.balances.wallet, cur)} available to withdraw.`)
    }
    batch.add(
      `INSERT INTO payments (id, user_id, direction, amount, currency, status, provider, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      paymentId,
      userId,
      direction,
      amount,
      cur,
      providers.name,
      idem.key,
      now,
      now,
    )
    batch.add("INSERT INTO payment_events (payment_id, from_status, to_status, source, created_at) VALUES (?, NULL, 'pending', 'api', ?)", paymentId, now)
    if (direction === 'outbound') {
      // Reserve immediately: the wallet cannot be spent twice while the payout is in flight.
      const entry = postEntry(batch, {
        kind: 'withdrawal_reserve',
        description: `Withdrawal requested ${formatMoney(amount, cur)}`,
        currency: cur,
        userId,
        simMonth: u.sim_month,
        paymentId,
        provider: providers.name,
        idempotencyKey: idem.key,
        now,
        postings: transfer(userAccount(userId, 'wallet', cur), systemAccount('payouts_in_flight', cur), amount),
      })
      new ActivityWriter(batch, userId, now, cur).add(
        u.sim_month,
        'withdraw',
        'Withdrew test money',
        `${formatMoney(amount, cur)} to your simulated bank`,
        -amount,
        entry,
      )
    }
    outboxId = enqueue(batch, {
      topic: 'payments.submit',
      payload: { paymentId },
      idempotencyKey: `payment:${paymentId}`,
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: direction === 'inbound' ? 'payment.deposit_requested' : 'payment.withdrawal_requested',
      target: paymentId,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { amount, currency: cur },
      now,
    })
    const placeholder: PaymentDTO = { id: paymentId, direction, amount, currency: cur, status: 'pending', failureReason: null, createdAt: now }
    return { result: { payment: placeholder }, message: 'Payment submitted.', status: 202 }
  })

  // Submit inline so the common case completes in one request. Failures are left to the outbox retries.
  try {
    await dispatchById(deps, outboxId)
  } catch {
    /* retried by the cron dispatcher */
  }
  const payment = await deps.db.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first<PaymentRow>()
  const dto = payment ? toPaymentDTO(payment) : outcome.result.payment
  return { result: { payment: dto }, message: paymentMessage(dto), status: dto.status === 'pending' || dto.status === 'processing' ? 202 : 200 }
}

export function paymentMessage(p: PaymentDTO): string {
  const amount = formatMoney(p.amount, p.currency)
  const inbound = p.direction === 'inbound'
  switch (p.status) {
    case 'settled':
      return inbound ? `${amount} test money added to your wallet.` : `${amount} sent to your simulated bank.`
    case 'failed':
      return inbound
        ? `The test deposit of ${amount} was declined${p.failureReason ? `: ${p.failureReason}` : '.'}`
        : `The withdrawal of ${amount} failed and the money is back in your wallet.`
    case 'reversed':
      return `The ${inbound ? 'deposit' : 'withdrawal'} of ${amount} was reversed.`
    default:
      return inbound
        ? `Your ${amount} deposit is processing. It will appear in your wallet shortly.`
        : `Your ${amount} withdrawal is processing. The money is reserved meanwhile.`
  }
}

export const deposit = (deps: Deps, userId: string, body: MoneyMovementBody, meta: RequestMeta, idem: IdempotencyContext) =>
  createPayment(deps, userId, 'inbound', body, meta, idem)

export const withdraw = (deps: Deps, userId: string, body: MoneyMovementBody, meta: RequestMeta, idem: IdempotencyContext) =>
  createPayment(deps, userId, 'outbound', body, meta, idem)

/** On idempotent replay, report the payment's CURRENT status rather than the stored snapshot. */
export async function refreshPaymentResult(
  deps: Deps,
  stored: { result: unknown; message: string },
): Promise<{ result: unknown; message: string; status?: number }> {
  const id = (stored.result as { payment?: { id?: string } } | null)?.payment?.id
  if (!id) return stored
  const row = await deps.db.prepare('SELECT * FROM payments WHERE id = ?').bind(id).first<PaymentRow>()
  if (!row) return stored
  const dto = toPaymentDTO(row)
  return { result: { payment: dto }, message: paymentMessage(dto), status: dto.status === 'pending' || dto.status === 'processing' ? 202 : 200 }
}
