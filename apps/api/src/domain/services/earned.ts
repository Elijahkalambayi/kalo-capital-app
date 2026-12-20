import type { EarnedDrawBody, EarnedPayDTO, WorkLinkBody } from '@kalo/shared'
import { DEMO_WORK, LIMITS, WORK_CONNECTOR_LABEL, earnedAccessFee, earnedAvailable, earnedWages, formatMoney, paydayPayout } from '@kalo/shared'
import { AppError, invalidState } from '../../http/errors'
import type { Batch } from '../../infra/db'
import type { Deps } from '../deps'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { loadPotStats } from './pot'
import type { WorkLinkRow } from './snapshot'

/** Borrower-facing earned-pay view. Connector labels are shown only to the worker. */
export function toEarnedPayDTO(link: WorkLinkRow | null, potCash: number): EarnedPayDTO {
  if (!link) {
    return {
      linked: false,
      connector: null,
      connectorLabel: null,
      hoursHundredths: 0,
      hourlyRate: 0,
      earned: 0,
      availableNow: 0,
      drawn: 0,
      feesOwed: 0,
      expectedPay: 0,
      paydayDeduction: 0,
      paydayRemaining: 0,
      shifts: [],
    }
  }
  const payout = paydayPayout(link.expected_pay, link.drawn, link.fees_owed)
  return {
    linked: true,
    connector: link.connector,
    connectorLabel: WORK_CONNECTOR_LABEL[link.connector],
    hoursHundredths: link.hours_hundredths,
    hourlyRate: link.hourly_rate,
    earned: link.earned,
    availableNow: earnedAvailable(link.earned, link.drawn, potCash),
    drawn: link.drawn,
    feesOwed: link.fees_owed,
    expectedPay: payout.expectedPay,
    paydayDeduction: payout.deduction,
    paydayRemaining: payout.remaining,
    shifts: DEMO_WORK.shifts,
  }
}

/** Simulated payroll / Open Banking link. No real credentials are collected. */
export async function linkWork(deps: Deps, userId: string, body: WorkLinkBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ connector: string }> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding before linking work.')
    if (snap.user.identity_status !== 'passed') throw invalidState('Complete identity verification before linking work.')
    const earned = earnedWages(DEMO_WORK.hoursHundredths, DEMO_WORK.hourlyRate)
    batch.add(
      `INSERT INTO work_links (user_id, connector, hours_hundredths, hourly_rate, earned, drawn, expected_pay, linked_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET connector = excluded.connector, hours_hundredths = excluded.hours_hundredths,
         hourly_rate = excluded.hourly_rate, earned = excluded.earned, expected_pay = excluded.expected_pay, linked_at = excluded.linked_at`,
      userId,
      body.connector,
      DEMO_WORK.hoursHundredths,
      DEMO_WORK.hourlyRate,
      earned,
      earned,
      now,
    )
    new ActivityWriter(batch, userId, now, snap.user.currency).add(
      snap.user.sim_month,
      'work_linked',
      'Work linked (simulated)',
      `${WORK_CONNECTOR_LABEL[body.connector]} · verified hours recorded. Lenders never see your employer.`,
    )
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'work.link',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { connector: body.connector },
      now,
    })
    return { result: { connector: body.connector }, message: `${WORK_CONNECTOR_LABEL[body.connector]} linked. Your earned pay is ready to draw.` }
  })
}

/** Instant earned-wage draw from the Kalo Pot. Repaid by payday deduction, not a named loan listing. */
export async function drawEarned(deps: Deps, userId: string, body: EarnedDrawBody, meta: RequestMeta, idem: IdempotencyContext) {
  return runUserMutation(
    deps,
    userId,
    idem,
    async (snap, batch, now): Promise<MutationOutcome<{ amount: number; fee: number; paydayRemaining: number; paydayDeduction: number }>> => {
      const u = snap.user
      const cur = u.currency
      const link = snap.workLink
      if (!link) throw invalidState('Link your work or paycheck before drawing earned pay.')
      if (body.currency !== cur) throw new AppError('validation_failed', `Only ${cur} is enabled.`, { fields: { currency: 'Unsupported currency.' } })
      if (body.amount < LIMITS.minEarnedDraw) throw new AppError('limit_exceeded', `The minimum earned-pay draw is ${formatMoney(LIMITS.minEarnedDraw, cur)}.`)
      const pot = await loadPotStats(deps.db, cur)
      const available = earnedAvailable(link.earned, link.drawn, pot.availableCash)
      if (body.amount > available) throw new AppError('limit_exceeded', `You can draw up to ${formatMoney(available, cur)} of earned pay right now.`)
      if (snap.balances.wallet + body.amount > LIMITS.maxWallet)
        throw new AppError('limit_exceeded', `This would take your wallet over the ${formatMoney(LIMITS.maxWallet, cur)} cap.`)

      const fee = earnedAccessFee(body.amount)
      batch.add('UPDATE work_links SET drawn = drawn + ?, fees_owed = fees_owed + ? WHERE user_id = ?', body.amount, fee, userId)
      const entry = postEntry(batch, {
        kind: 'earned_draw',
        description: `Earned pay draw ${formatMoney(body.amount, cur)}`,
        currency: cur,
        userId,
        simMonth: u.sim_month,
        idempotencyKey: idem.key,
        now,
        postings: [
          { account: systemAccount('kalo_pot', cur), amount: -body.amount },
          { account: userAccount(userId, 'wallet', cur), amount: body.amount },
          { account: systemAccount('loan_book', cur), amount: body.amount },
          { account: userAccount(userId, 'credit', cur), amount: -body.amount },
        ],
      })
      const payout = paydayPayout(link.expected_pay, link.drawn + body.amount, link.fees_owed + fee)
      new ActivityWriter(batch, userId, now, cur).add(
        u.sim_month,
        'earned_draw',
        'Took out earned pay from the Kalo Pot',
        `${formatMoney(payout.deduction, cur)} will be deducted on payday, including a ${formatMoney(fee, cur)} flat access fee. Remaining payout ${formatMoney(payout.remaining, cur)}.`,
        body.amount,
        entry,
      )
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'earned.draw',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { amount: body.amount, fee },
        now,
      })
      return {
        result: { amount: body.amount, fee, paydayRemaining: payout.remaining, paydayDeduction: payout.deduction },
        message: `${formatMoney(body.amount, cur)} drawn instantly. ${formatMoney(payout.deduction, cur)} will be deducted on payday, including the ${formatMoney(fee, cur)} access fee.`,
        status: 201,
      }
    },
  )
}

/**
 * Payday: the drawn amount is deducted from the simulated paycheck.
 * Cash returns to the pot from the demo payroll reserve; the worker's wallet is unchanged.
 */
export function settleEarnedPayday(
  batch: Batch,
  link: WorkLinkRow,
  userId: string,
  currency: 'GBP' | 'USD',
  month: number,
  now: number,
  activity: ActivityWriter,
) {
  if (link.drawn <= 0 && link.fees_owed <= 0) return 0
  const drawn = link.drawn
  const fee = link.fees_owed
  batch.add('UPDATE work_links SET drawn = 0, fees_owed = 0 WHERE user_id = ?', userId)
  // Drawn principal returns to the pot. The flat fee is booked as fee income that funds lender target returns.
  const postings = [
    { account: userAccount(userId, 'credit', currency), amount: drawn },
    { account: systemAccount('loan_book', currency), amount: -drawn },
    { account: systemAccount('kalo_pot', currency), amount: drawn },
    { account: systemAccount('pot_reserve', currency), amount: -(drawn + fee) },
  ]
  if (fee > 0) postings.push({ account: systemAccount('interest_income', currency), amount: fee })
  postEntry(batch, {
    kind: 'earned_payday',
    description: `Payday deduction ${formatMoney(drawn + fee, currency)}`,
    currency,
    userId,
    simMonth: month,
    now,
    postings: postings.filter((p) => p.amount !== 0),
  })
  activity.add(
    month,
    'payday',
    'Payday deduction',
    `${formatMoney(drawn + fee, currency)} was deducted from this payday, including ${formatMoney(fee, currency)} in flat access fees.`,
  )
  return drawn
}
