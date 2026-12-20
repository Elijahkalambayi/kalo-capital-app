import type { CreditDrawBody, InstalmentStatus } from '@kalo/shared'
import {
  LIMITS,
  buildRepaymentSchedule,
  creditInstalmentPrincipal,
  decideCredit,
  formatBps,
  formatMoney,
  nextInstalment,
  settlementQuote,
  trustScore,
} from '@kalo/shared'
import { AppError, insufficientFunds, invalidState } from '../../http/errors'
import type { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import type { Posting } from '../ledger/ledger'
import { postEntry, systemAccount, transfer, userAccount } from '../ledger/ledger'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { callProvider, liveProviders } from './providers'
import type { DrawdownRow, InstalmentRow, UserSnapshot } from './snapshot'
import { loadPotStats } from './pot'
import { activeDrawdown, instalmentsOf, trustInputOf } from './snapshot'

/** Applying is a transparent, deterministic decision; the lending partner may confirm or reduce it. */
export async function applyForCredit(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  const providers = liveProviders(deps)
  return runUserMutation(
    deps,
    userId,
    idem,
    async (snap, batch, now): Promise<MutationOutcome<{ approved: boolean; limit: number; aprBps: number; score: number; reasons: string[] }>> => {
      const u = snap.user
      if (u.onboarded !== 1) throw invalidState('Finish onboarding before applying for credit.')
      if (activeDrawdown(snap)) throw invalidState('Repay your current drawdown before re-applying.')
      const score = trustScore(trustInputOf(snap))
      const internal = decideCredit({ score, identityVerified: u.identity_status === 'passed', instalmentStatuses: snap.instalments.map((i) => i.status) })
      const decision = await callProvider(() =>
        providers.lending.assessApplication({
          userId,
          score,
          internalDecision: { approved: internal.approved, limit: internal.limit, aprBps: internal.aprBps, reasons: internal.reasons },
          idempotencyKey: `credit.apply:${userId}:${u.sim_month}:${score}`,
        }),
      )
      // A partner can only make the offer more conservative than our transparent model.
      const approved = internal.approved && decision.approved
      const limit = approved ? Math.min(internal.limit, decision.limit) : 0
      const aprBps = approved ? Math.max(internal.aprBps, decision.aprBps) : 0
      const reasons = approved ? internal.reasons : internal.reasons.length ? internal.reasons : decision.reasons
      batch.add(
        `INSERT INTO credit_lines (user_id, status, currency, limit_amount, apr_bps, decided_month, decided_score, reasons, provider_ref, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET status = excluded.status, limit_amount = excluded.limit_amount, apr_bps = excluded.apr_bps,
         decided_month = excluded.decided_month, decided_score = excluded.decided_score, reasons = excluded.reasons,
         provider_ref = excluded.provider_ref, updated_at = excluded.updated_at`,
        userId,
        approved ? 'approved' : 'declined',
        u.currency,
        limit,
        aprBps,
        u.sim_month,
        score,
        JSON.stringify(reasons),
        decision.reference,
        now,
      )
      const activity = new ActivityWriter(batch, userId, now, u.currency)
      if (approved)
        activity.add(
          u.sim_month,
          'credit_approved',
          'Credit approved',
          `Up to ${formatMoney(limit, u.currency)} at ${formatBps(aprBps)} APR (Trust Score ${score})`,
        )
      else activity.add(u.sim_month, 'credit_declined', 'Credit not approved yet', reasons.join(' '))
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'credit.apply',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { approved, score, limit },
        now,
      })
      return {
        result: { approved, limit, aprBps, score, reasons },
        message: approved
          ? `Approved for up to ${formatMoney(limit, u.currency)} at ${formatBps(aprBps)} APR.`
          : 'Not approved yet. See the reasons and tips to improve.',
      }
    },
  )
}

export async function drawCredit(deps: Deps, userId: string, body: CreditDrawBody, meta: RequestMeta, idem: IdempotencyContext) {
  const providers = liveProviders(deps)
  return runUserMutation(deps, userId, idem, async (snap, batch, now): Promise<MutationOutcome<{ drawdownId: string; totalRepayable: number }>> => {
    const u = snap.user
    const cur = u.currency
    const line = snap.creditLine
    if (!line || line.status !== 'approved') throw invalidState('Apply for credit and get approved first.')
    if (u.identity_status !== 'passed') throw invalidState('Complete identity verification before drawing.')
    if (activeDrawdown(snap)) throw invalidState('You can have one drawdown at a time. Repay it to draw again.')
    if (body.amount < LIMITS.minDrawdown) throw new AppError('limit_exceeded', `The minimum drawdown is ${formatMoney(LIMITS.minDrawdown, cur)}.`)
    if (body.amount > line.limit_amount) throw new AppError('limit_exceeded', `Your limit is ${formatMoney(line.limit_amount, cur)}.`)
    if (snap.balances.wallet + body.amount > LIMITS.maxWallet)
      throw new AppError('limit_exceeded', `This would take your wallet over the ${formatMoney(LIMITS.maxWallet, cur)} cap.`)
    const pot = await loadPotStats(deps.db, cur)
    if (body.amount > pot.availableCash)
      throw new AppError('limit_exceeded', `The Kalo Pot has ${formatMoney(pot.availableCash, cur)} available to draw right now.`)

    const schedule = buildRepaymentSchedule(body.amount, line.apr_bps, body.term, u.sim_month)
    const drawdownId = newId('drw')
    batch.add(
      `INSERT INTO drawdowns (id, user_id, currency, principal, apr_bps, term, start_month, total_repayable, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      drawdownId,
      userId,
      cur,
      body.amount,
      line.apr_bps,
      body.term,
      u.sim_month,
      schedule.total,
      now,
    )
    for (const i of schedule.instalments)
      batch.add('INSERT INTO instalments (drawdown_id, n, due_month, amount) VALUES (?, ?, ?, ?)', drawdownId, i.n, i.dueMonth, i.amount)
    const credit = userAccount(userId, 'credit', cur)
    // Instant draw: cash leaves the live Kalo Pot into the wallet. The credit
    // account records principal + interest owed. Lenders never see this borrower.
    const postings: Posting[] = [
      { account: systemAccount('kalo_pot', cur), amount: -body.amount },
      { account: userAccount(userId, 'wallet', cur), amount: body.amount },
      { account: systemAccount('loan_book', cur), amount: body.amount },
      { account: credit, amount: -body.amount },
    ]
    if (schedule.interest > 0) postings.push(...transfer(credit, systemAccount('interest_income', cur), schedule.interest))
    const entry = postEntry(batch, {
      kind: 'credit_drawdown',
      description: `Instant pot draw ${formatMoney(body.amount, cur)} over ${body.term} months`,
      currency: cur,
      userId,
      simMonth: u.sim_month,
      idempotencyKey: idem.key,
      now,
      postings,
    })
    new ActivityWriter(batch, userId, now, cur).add(
      u.sim_month,
      'credit_draw',
      'Drew from the Kalo Pot',
      `${body.term} instalments, ${formatMoney(schedule.total, cur)} total to repay. Your identity stays hidden from lenders.`,
      body.amount,
      entry,
    )
    enqueue(batch, {
      topic: 'lending.originate',
      payload: { drawdownId, userId, principal: body.amount, term: body.term, aprBps: line.apr_bps, provider: providers.name },
      idempotencyKey: `lending.originate:${drawdownId}`,
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'credit.draw',
      target: drawdownId,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { amount: body.amount, term: body.term },
      now,
    })
    return {
      result: { drawdownId, totalRepayable: schedule.total },
      message: `${formatMoney(body.amount, cur)} drawn instantly from the Kalo Pot. You'll repay ${formatMoney(schedule.total, cur)} over ${body.term} months.`,
      status: 201,
    }
  })
}

/** Marks an instalment paid in full, as `paid_late` when it was missed or is past due. */
function payInstalment(batch: Batch, i: InstalmentRow, month: number): InstalmentStatus {
  const status: InstalmentStatus = i.status === 'missed' || i.due_month < month ? 'paid_late' : 'paid'
  batch.add('UPDATE instalments SET paid = amount, status = ?, paid_month = ? WHERE drawdown_id = ? AND n = ?', status, month, i.drawdown_id, i.n)
  return status
}

function closeIfRepaid(batch: Batch, d: DrawdownRow, remainingUnpaid: number) {
  if (remainingUnpaid === 0) batch.add("UPDATE drawdowns SET status = 'repaid' WHERE id = ? AND status = 'active'", d.id)
}

/** Shared by manual repayment and autopay during month advance. */
export function repayInstalment(
  batch: Batch,
  snap: UserSnapshot,
  d: DrawdownRow,
  i: InstalmentRow,
  month: number,
  now: number,
  activity: ActivityWriter,
  meta: { auto: boolean; idempotencyKey: string | null },
): { amount: number; status: InstalmentStatus } {
  const userId = snap.user.id
  const cur = snap.user.currency
  const amount = i.amount - i.paid
  const principalPart = Math.min(amount, creditInstalmentPrincipal(d.principal, d.term, i.n))
  const postings: Posting[] = [...transfer(userAccount(userId, 'wallet', cur), userAccount(userId, 'credit', cur), amount)]
  // Principal cash returns to the pot so the next borrower can draw instantly.
  if (principalPart > 0) {
    postings.push({ account: systemAccount('kalo_pot', cur), amount: principalPart })
    postings.push({ account: systemAccount('loan_book', cur), amount: -principalPart })
  }
  const entry = postEntry(batch, {
    kind: 'credit_repayment',
    description: `Instalment ${i.n} of ${d.term}${meta.auto ? ' (autopay)' : ''}`,
    currency: cur,
    userId,
    simMonth: month,
    idempotencyKey: meta.idempotencyKey,
    now,
    postings,
  })
  const status = payInstalment(batch, i, month)
  activity.add(
    month,
    'credit_repay',
    meta.auto ? `Autopay: instalment ${i.n}` : `Repaid instalment ${i.n}`,
    status === 'paid_late' ? 'Paid late' : 'Paid on time',
    -amount,
    entry,
  )
  enqueue(batch, {
    topic: 'lending.repayment',
    payload: { drawdownId: d.id, reference: d.provider_ref ?? d.id, amount },
    idempotencyKey: `lending.repayment:${d.id}:${i.n}`,
    now,
  })
  return { amount, status }
}

export async function repayCredit(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext) {
  liveProviders(deps)
  return runUserMutation(
    deps,
    userId,
    idem,
    (snap, batch, now): MutationOutcome<{ instalment: number; amount: number; status: InstalmentStatus; drawdownRepaid: boolean }> => {
      const d = activeDrawdown(snap)
      if (!d) throw invalidState('You have no active drawdown to repay.')
      const inst = instalmentsOf(snap, d.id)
      const next = nextInstalment(inst.map((i) => ({ ...i, dueMonth: i.due_month })))
      if (!next) throw invalidState('Every instalment is already paid.')
      const owed = next.amount - next.paid
      if (owed > snap.balances.wallet) throw insufficientFunds(`You need ${formatMoney(owed, snap.user.currency)} in your wallet for this instalment.`)
      const activity = new ActivityWriter(batch, userId, now, snap.user.currency)
      const res = repayInstalment(batch, snap, d, next, snap.user.sim_month, now, activity, { auto: false, idempotencyKey: idem.key })
      const unpaidLeft = inst.filter((i) => i.n !== next.n && i.status !== 'paid' && i.status !== 'paid_late').length
      closeIfRepaid(batch, d, unpaidLeft)
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'credit.repay',
        target: d.id,
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { n: next.n, amount: owed },
        now,
      })
      return {
        result: { instalment: next.n, amount: owed, status: res.status, drawdownRepaid: unpaidLeft === 0 },
        message:
          unpaidLeft === 0
            ? `Paid ${formatMoney(owed, snap.user.currency)}. Your drawdown is fully repaid.`
            : `Paid instalment ${next.n} (${formatMoney(owed, snap.user.currency)}).`,
      }
    },
  )
}

/** Early settlement: pay what is outstanding minus the interest on instalments not yet due. */
export async function settleCredit(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext) {
  liveProviders(deps)
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ paid: number; rebate: number }> => {
    const d = activeDrawdown(snap)
    if (!d) throw invalidState('You have no active drawdown to settle.')
    const cur = snap.user.currency
    const month = snap.user.sim_month
    const inst = instalmentsOf(snap, d.id)
    const quote = settlementQuote(
      { principal: d.principal, totalRepayable: d.total_repayable, term: d.term },
      inst.map((i) => ({ n: i.n, dueMonth: i.due_month, amount: i.amount, paid: i.paid, status: i.status })),
      month,
    )
    if (quote.outstanding === 0) throw invalidState('Nothing is outstanding.')
    if (quote.payNow > snap.balances.wallet) throw insufficientFunds(`You need ${formatMoney(quote.payNow, cur)} in your wallet to settle.`)
    const credit = userAccount(userId, 'credit', cur)
    const unpaid = inst.filter((i) => i.status === 'upcoming' || i.status === 'missed')
    const principalLeft = unpaid.reduce((a, i) => a + creditInstalmentPrincipal(d.principal, d.term, i.n), 0)
    const postings: Posting[] = []
    if (quote.payNow > 0) postings.push(...transfer(userAccount(userId, 'wallet', cur), credit, quote.payNow))
    if (quote.rebate > 0) postings.push(...transfer(systemAccount('interest_income', cur), credit, quote.rebate))
    if (principalLeft > 0) {
      postings.push({ account: systemAccount('kalo_pot', cur), amount: principalLeft })
      postings.push({ account: systemAccount('loan_book', cur), amount: -principalLeft })
    }
    const entry = postEntry(batch, {
      kind: 'credit_settlement',
      description: `Early settlement${quote.rebate ? `, ${formatMoney(quote.rebate, cur)} interest rebate` : ''}`,
      currency: cur,
      userId,
      simMonth: month,
      idempotencyKey: idem.key,
      now,
      postings,
    })
    for (const i of inst) if (i.status === 'upcoming' || i.status === 'missed') payInstalment(batch, i, month)
    batch.add("UPDATE drawdowns SET status = 'repaid' WHERE id = ? AND status = 'active'", d.id)
    new ActivityWriter(batch, userId, now, cur).add(
      month,
      'credit_repay',
      'Settled early',
      quote.rebate ? `You saved ${formatMoney(quote.rebate, cur)} in interest` : 'Drawdown fully repaid',
      -quote.payNow,
      entry,
    )
    enqueue(batch, {
      topic: 'lending.repayment',
      payload: { drawdownId: d.id, reference: d.provider_ref ?? d.id, amount: quote.payNow },
      idempotencyKey: `lending.repayment:${d.id}:settlement`,
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'credit.settle',
      target: d.id,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: quote,
      now,
    })
    return {
      result: { paid: quote.payNow, rebate: quote.rebate },
      message: `Settled for ${formatMoney(quote.payNow, cur)}${quote.rebate ? `, saving ${formatMoney(quote.rebate, cur)} interest` : ''}.`,
    }
  })
}
