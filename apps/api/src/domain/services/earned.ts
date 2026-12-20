import type {
  CapPercent,
  EarnedDrawBody,
  EarnedPayDTO,
  EarnedPrefsBody,
  EarningsWindow,
  ShiftCompleteBody,
  ShiftDTO,
  WindowOverviewDTO,
  WorkLinkBody,
} from '@kalo/shared'
import {
  DEMO_HOURLY_RATE,
  DEMO_SHIFT_SEEDS,
  DEMO_SHIFT_SEEDS_LOCKED,
  DEMO_SIM_DAY,
  EARNINGS_WINDOWS,
  LIMITS,
  WORK_CONNECTOR_LABEL,
  capPercentFromBps,
  earnedAccessFee,
  earnedWages,
  formatMoney,
  paydayPayout,
  windowEarnings,
} from '@kalo/shared'
import { AppError, invalidState, notFound } from '../../http/errors'
import type { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { loadPotStats } from './pot'
import type { EarnedDrawRow, WorkLinkRow, WorkShiftRow } from './snapshot'

const DATE_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function toShiftDTO(row: WorkShiftRow): ShiftDTO {
  return {
    id: row.id,
    label: row.label,
    dayIndex: row.day_index,
    dateLabel: `Day ${row.day_index + 1} · ${DATE_LABELS[row.day_index % 7]}`,
    startTime: row.start_time,
    endTime: row.end_time,
    hoursHundredths: row.hours_hundredths,
    hourlyRate: row.hourly_rate,
    earnedAmount: row.status === 'completed' ? row.earned_amount : 0,
    status: row.status,
    unlocked: row.status === 'completed',
  }
}

function overview(
  shifts: WorkShiftRow[],
  draws: EarnedDrawRow[],
  link: WorkLinkRow,
  window: EarningsWindow,
  potCash: number,
  simMonth: number,
): WindowOverviewDTO {
  const monthShifts = shifts.filter((s) => s.sim_month === simMonth)
  const monthDraws = draws.filter((d) => d.sim_month === simMonth)
  const stats = windowEarnings(
    monthShifts.map((s) => ({
      id: s.id,
      dayIndex: s.day_index,
      hoursHundredths: s.hours_hundredths,
      hourlyRate: s.hourly_rate,
      earnedAmount: s.earned_amount,
      status: s.status,
    })),
    monthDraws.map((d) => ({ amount: d.amount, fee: d.fee, dayIndex: d.day_index, settled: d.settled === 1 })),
    link.sim_day,
    window,
    capPercentFromBps(link.cap_bps),
    potCash,
    link.preview_empty === 1,
  )
  return { window, ...stats }
}

/** Borrower-facing earned-pay view. Connector labels are shown only to the worker. */
export function toEarnedPayDTO(
  link: WorkLinkRow | null,
  potCash: number,
  shifts: WorkShiftRow[] = [],
  draws: EarnedDrawRow[] = [],
  simMonth = 0,
): EarnedPayDTO {
  const emptyWindows: WindowOverviewDTO[] = EARNINGS_WINDOWS.map((window) => ({
    window,
    completedShifts: 0,
    hoursHundredths: 0,
    verifiedEarnings: 0,
    capPercent: 50,
    capAmount: 0,
    drawn: 0,
    fees: 0,
    available: 0,
  }))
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
      capPercent: 50,
      window: 'day',
      simDay: DEMO_SIM_DAY,
      completedShifts: 0,
      verifiedEarnings: 0,
      drawnInWindow: 0,
      capAmount: 0,
      unlockHint: null,
      previewEmpty: false,
      shifts: [],
      draws: [],
      windows: emptyWindows,
    }
  }
  const windows = EARNINGS_WINDOWS.map((window) => overview(shifts, draws, link, window, potCash, simMonth))
  const active = windows.find((w) => w.window === link.earnings_window) ?? windows[0]!
  const monthEarned = shifts.filter((s) => s.sim_month === simMonth && s.status === 'completed').reduce((a, s) => a + s.earned_amount, 0)
  const monthHours = shifts.filter((s) => s.sim_month === simMonth && s.status === 'completed').reduce((a, s) => a + s.hours_hundredths, 0)
  const payout = paydayPayout(monthEarned, link.drawn, link.fees_owed)
  const locked = active.completedShifts === 0
  return {
    linked: true,
    connector: link.connector,
    connectorLabel: WORK_CONNECTOR_LABEL[link.connector],
    hoursHundredths: monthHours,
    hourlyRate: DEMO_HOURLY_RATE,
    earned: monthEarned,
    availableNow: active.available,
    drawn: link.drawn,
    feesOwed: link.fees_owed,
    expectedPay: payout.expectedPay,
    paydayDeduction: payout.deduction,
    paydayRemaining: payout.remaining,
    capPercent: capPercentFromBps(link.cap_bps),
    window: link.earnings_window,
    simDay: link.sim_day,
    completedShifts: active.completedShifts,
    verifiedEarnings: active.verifiedEarnings,
    drawnInWindow: active.drawn,
    capAmount: active.capAmount,
    unlockHint: locked ? 'Pay unlocks only after a shift is completed. You cannot draw earned pay until then.' : null,
    previewEmpty: link.preview_empty === 1,
    shifts: shifts.filter((s) => s.sim_month === simMonth).map(toShiftDTO),
    draws: draws
      .filter((d) => d.sim_month === simMonth)
      .map((d) => ({ id: d.id, amount: d.amount, fee: d.fee, dayIndex: d.day_index, settled: d.settled === 1, createdAt: d.created_at })),
    windows,
  }
}

function seedShifts(batch: Batch, userId: string, simMonth: number, locked: boolean, now: number) {
  batch.add('DELETE FROM work_shifts WHERE user_id = ? AND sim_month = ?', userId, simMonth)
  const seeds = locked ? DEMO_SHIFT_SEEDS_LOCKED : DEMO_SHIFT_SEEDS
  for (const seed of seeds) {
    const earned = seed.status === 'completed' ? earnedWages(seed.hoursHundredths, DEMO_HOURLY_RATE) : 0
    batch.add(
      `INSERT INTO work_shifts (id, user_id, sim_month, day_index, label, start_time, end_time, hours_hundredths, hourly_rate, earned_amount, status, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('shf'),
      userId,
      simMonth,
      seed.dayIndex,
      seed.label,
      seed.startTime,
      seed.endTime,
      seed.hoursHundredths,
      DEMO_HOURLY_RATE,
      earned,
      seed.status,
      seed.status === 'completed' ? now : null,
    )
  }
}

/** Simulated payroll / Open Banking link. No real credentials are collected. */
export async function linkWork(deps: Deps, userId: string, body: WorkLinkBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ connector: string }> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding before linking work.')
    if (snap.user.identity_status !== 'passed') throw invalidState('Complete identity verification before linking work.')
    batch.add(
      `INSERT INTO work_links (user_id, connector, hours_hundredths, hourly_rate, earned, drawn, expected_pay, linked_at, cap_bps, earnings_window, sim_day, preview_empty)
       VALUES (?, ?, 0, ?, 0, 0, 0, ?, 5000, 'day', ?, 0)
       ON CONFLICT(user_id) DO UPDATE SET connector = excluded.connector, linked_at = excluded.linked_at, preview_empty = 0, sim_day = excluded.sim_day`,
      userId,
      body.connector,
      DEMO_HOURLY_RATE,
      now,
      DEMO_SIM_DAY,
    )
    const hasShifts = snap.shifts.some((s) => s.sim_month === snap.user.sim_month)
    if (!hasShifts) seedShifts(batch, userId, snap.user.sim_month, false, now)
    new ActivityWriter(batch, userId, now, snap.user.currency).add(
      snap.user.sim_month,
      'work_linked',
      'Work linked (simulated)',
      `${WORK_CONNECTOR_LABEL[body.connector]} · shifts recorded. Pay unlocks when a shift is completed. Lenders never see your employer.`,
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
    return { result: { connector: body.connector }, message: `${WORK_CONNECTOR_LABEL[body.connector]} linked. Complete today's shift to unlock day pay.` }
  })
}

export async function setEarnedPrefs(deps: Deps, userId: string, body: EarnedPrefsBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ capPercent: CapPercent; window: EarningsWindow }> => {
    if (!snap.workLink) throw invalidState('Link your work before choosing a withdrawal cap.')
    batch.add('UPDATE work_links SET cap_bps = ?, earnings_window = ?, preview_empty = 0 WHERE user_id = ?', body.capPercent * 100, body.window, userId)
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'earned.prefs',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { capPercent: body.capPercent, window: body.window },
      now,
    })
    return {
      result: { capPercent: body.capPercent, window: body.window },
      message: `Withdrawal cap set to ${body.capPercent}% of verified ${body.window} earnings.`,
    }
  })
}

/** Demo control: mark a scheduled or in-progress shift completed so its pay unlocks immediately. */
export async function completeShift(deps: Deps, userId: string, body: ShiftCompleteBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ shiftId: string; earnedAmount: number }> => {
    if (!snap.workLink) throw invalidState('Link your work before completing a shift.')
    const shift = snap.shifts.find((s) => s.id === body.shiftId && s.user_id === userId)
    if (!shift) throw notFound('Shift')
    if (shift.sim_month !== snap.user.sim_month) throw invalidState('That shift is not in the current pay period.')
    if (shift.status === 'completed') throw invalidState('That shift is already completed.')
    if (shift.day_index > snap.workLink.sim_day) throw invalidState('That shift has not started yet.')
    const earned = earnedWages(shift.hours_hundredths, shift.hourly_rate)
    batch.add(`UPDATE work_shifts SET status = 'completed', earned_amount = ?, completed_at = ? WHERE id = ? AND user_id = ?`, earned, now, shift.id, userId)
    batch.add('UPDATE work_links SET preview_empty = 0 WHERE user_id = ?', userId)
    const completed = snap.shifts
      .filter((s) => s.sim_month === snap.user.sim_month && (s.status === 'completed' || s.id === shift.id))
      .map((s) => (s.id === shift.id ? { ...s, status: 'completed' as const, earned_amount: earned } : s))
    const total = completed.reduce((a, s) => a + s.earned_amount, 0)
    const hours = completed.reduce((a, s) => a + s.hours_hundredths, 0)
    batch.add('UPDATE work_links SET earned = ?, expected_pay = ?, hours_hundredths = ? WHERE user_id = ?', total, total, hours, userId)
    new ActivityWriter(batch, userId, now, snap.user.currency).add(
      snap.user.sim_month,
      'work_linked',
      'Shift completed',
      `${shift.label} verified. ${formatMoney(earned, snap.user.currency)} is now earned pay.`,
    )
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'shift.complete',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { shiftId: shift.id },
      now,
    })
    return { result: { shiftId: shift.id, earnedAmount: earned }, message: `${shift.label} completed. Verified pay is available to draw.` }
  })
}

/** Demo control: show the locked state with no completed shifts in the current window. */
export async function previewEmptyShifts(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ previewEmpty: true }> => {
    if (!snap.workLink) throw invalidState('Link your work before previewing the locked state.')
    batch.add('UPDATE work_links SET preview_empty = 1 WHERE user_id = ?', userId)
    audit(batch, { actorType: 'user', actorId: userId, action: 'shift.preview_empty', requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { previewEmpty: true }, message: 'Previewing no completed shifts. Available pay is £0.00 until a shift is completed.' }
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
      const view = toEarnedPayDTO(link, pot.availableCash, snap.shifts, snap.earnedDraws, u.sim_month)
      if (view.completedShifts === 0) throw new AppError('limit_exceeded', 'Pay unlocks only after a shift is completed.')
      if (body.amount > view.availableNow)
        throw new AppError('limit_exceeded', `You can draw up to ${formatMoney(view.availableNow, cur)} of earned pay in this ${view.window} window.`)
      if (snap.balances.wallet + body.amount > LIMITS.maxWallet)
        throw new AppError('limit_exceeded', `This would take your wallet over the ${formatMoney(LIMITS.maxWallet, cur)} cap.`)

      const fee = earnedAccessFee(body.amount)
      batch.add('UPDATE work_links SET drawn = drawn + ?, fees_owed = fees_owed + ? WHERE user_id = ?', body.amount, fee, userId)
      batch.add(
        'INSERT INTO earned_draws (id, user_id, sim_month, day_index, amount, fee, settled, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
        newId('edr'),
        userId,
        u.sim_month,
        link.sim_day,
        body.amount,
        fee,
        now,
      )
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
      const monthEarned = snap.shifts.filter((s) => s.sim_month === u.sim_month && s.status === 'completed').reduce((a, s) => a + s.earned_amount, 0)
      const payout = paydayPayout(monthEarned, link.drawn + body.amount, link.fees_owed + fee)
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
        detail: { amount: body.amount, fee, window: link.earnings_window, capBps: link.cap_bps },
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
 * The next month starts with no completed shifts, so pay stays locked until a shift finishes.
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
  batch.add('UPDATE earned_draws SET settled = 1 WHERE user_id = ? AND settled = 0', userId)
  seedShifts(batch, userId, month + 1, true, now)
  batch.add('UPDATE work_links SET sim_day = ?, preview_empty = 0, earned = 0, expected_pay = 0, hours_hundredths = 0 WHERE user_id = ?', DEMO_SIM_DAY, userId)
  if (link.drawn <= 0 && link.fees_owed <= 0) return 0
  const drawn = link.drawn
  const fee = link.fees_owed
  batch.add('UPDATE work_links SET drawn = 0, fees_owed = 0 WHERE user_id = ?', userId)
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
