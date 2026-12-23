import type {
  CapPercent,
  DemoRateBody,
  EarnedDrawBody,
  EarnedPayDTO,
  EarnedPrefsBody,
  EarningsWindow,
  ShiftCompleteBody,
  ShiftDTO,
  WindowOverviewDTO,
  WorkLinkBody,
  ConnectedJobDTO,
} from '@kalo/shared'
import {
  DEMO_HOURLY_RATE,
  DEMO_SHIFT_SEEDS,
  DEMO_SHIFT_SEEDS_LOCKED,
  DEMO_SIM_DAY,
  EARNINGS_WINDOWS,
  LIMITS,
  LIVING_WAGE_ANNUAL,
  PAY_CYCLE_LABEL,
  PAYDAY_SETTLEMENT_NOTE,
  SHIFT_SYNC_LABEL,
  WORK_CONNECTOR_LABEL,
  annualizedPay,
  capPercentFromBps,
  earnedAccessFee,
  earnedWages,
  formatMoney,
  isAtOrBelowLivingWage,
  mandatoryCapPercent,
  paydayPayout,
  shiftCountsForInstantPay,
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
import type { EarnedDrawRow, EmployerRow, WorkLinkRow, WorkShiftRow } from './snapshot'

const DATE_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const PUNCH_HINT = 'Pay unlocks only after you punch in and out of a shift. Tips and bonuses that are not in punch data arrive in your next regular paycheck.'

function shiftLike(row: WorkShiftRow) {
  return {
    id: row.id,
    dayIndex: row.day_index,
    hoursHundredths: row.hours_hundredths,
    hourlyRate: row.hourly_rate,
    earnedAmount: row.earned_amount,
    status: row.status,
    punchedIn: row.punched_in === 1,
    punchedOut: row.punched_out === 1,
    tipsAmount: row.tips_amount,
    bonusAmount: row.bonus_amount,
  }
}

function toShiftDTO(row: WorkShiftRow): ShiftDTO {
  const like = shiftLike(row)
  const unlocked = shiftCountsForInstantPay(like)
  return {
    id: row.id,
    label: row.label,
    dayIndex: row.day_index,
    dateLabel: `Day ${row.day_index + 1} · ${DATE_LABELS[row.day_index % 7]}`,
    startTime: row.start_time,
    endTime: row.end_time,
    hoursHundredths: row.hours_hundredths,
    hourlyRate: row.hourly_rate,
    earnedAmount: unlocked ? row.earned_amount : 0,
    tipsAmount: row.tips_amount,
    bonusAmount: row.bonus_amount,
    punchedIn: row.punched_in === 1,
    punchedOut: row.punched_out === 1,
    status: row.status,
    unlocked,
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
    monthShifts.map(shiftLike),
    monthDraws.map((d) => ({ amount: d.amount, fee: d.fee, dayIndex: d.day_index, settled: d.settled === 1 })),
    link.sim_day,
    window,
    capPercentFromBps(link.cap_bps),
    potCash,
    link.preview_empty === 1,
    link.hourly_rate,
  )
  return { window, ...stats }
}

function emptyWindow(window: EarningsWindow): WindowOverviewDTO {
  return {
    window,
    completedShifts: 0,
    hoursHundredths: 0,
    verifiedEarnings: 0,
    excludedTips: 0,
    excludedBonuses: 0,
    optionalCapPercent: 50,
    mandatoryCapPercent: 50,
    capPercent: 50,
    capAmount: 0,
    drawn: 0,
    fees: 0,
    available: 0,
    recommendFifty: false,
  }
}

/** Borrower-facing earned-pay view. Connector labels are shown only to the worker. */
function connectedJobOf(link: WorkLinkRow, employer: EmployerRow | null): ConnectedJobDTO | null {
  if (!employer) return null
  const method = link.shift_sync_method ?? 'invite_code'
  return {
    employerId: employer.id,
    employerName: employer.name,
    payCycle: employer.pay_cycle,
    payCycleLabel: PAY_CYCLE_LABEL[employer.pay_cycle],
    hourlyRate: link.hourly_rate,
    shiftSyncMethod: method,
    shiftSyncLabel: SHIFT_SYNC_LABEL[method],
    paydayNote: PAYDAY_SETTLEMENT_NOTE,
    verified: true,
  }
}

export function toEarnedPayDTO(
  link: WorkLinkRow | null,
  potCash: number,
  shifts: WorkShiftRow[] = [],
  draws: EarnedDrawRow[] = [],
  simMonth = 0,
  employer: EmployerRow | null = null,
): EarnedPayDTO {
  const emptyWindows = EARNINGS_WINDOWS.map(emptyWindow)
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
      optionalCapPercent: 50,
      mandatoryCapPercent: 50,
      window: 'day',
      simDay: DEMO_SIM_DAY,
      completedShifts: 0,
      verifiedEarnings: 0,
      excludedTips: 0,
      excludedBonuses: 0,
      drawnInWindow: 0,
      capAmount: 0,
      annualizedPay: 0,
      livingWageAnnual: LIVING_WAGE_ANNUAL,
      belowLivingWage: true,
      recommendFifty: false,
      unlockHint: null,
      punchHint: PUNCH_HINT,
      previewEmpty: false,
      shifts: [],
      draws: [],
      windows: emptyWindows,
      connectedJob: null,
    }
  }
  const windows = EARNINGS_WINDOWS.map((window) => overview(shifts, draws, link, window, potCash, simMonth))
  const active = windows.find((w) => w.window === link.earnings_window) ?? windows[0]!
  const verified = shifts.filter((s) => s.sim_month === simMonth && shiftCountsForInstantPay(shiftLike(s)))
  const monthEarned = verified.reduce((a, s) => a + s.earned_amount, 0)
  const monthHours = verified.reduce((a, s) => a + s.hours_hundredths, 0)
  const payout = paydayPayout(monthEarned, link.drawn, link.fees_owed)
  const locked = active.completedShifts === 0
  const optional = capPercentFromBps(link.cap_bps)
  const mandatory = mandatoryCapPercent(link.hourly_rate)
  return {
    linked: true,
    connector: link.connector,
    connectorLabel: WORK_CONNECTOR_LABEL[link.connector],
    hoursHundredths: monthHours,
    hourlyRate: link.hourly_rate,
    earned: monthEarned,
    availableNow: active.available,
    drawn: link.drawn,
    feesOwed: link.fees_owed,
    expectedPay: payout.expectedPay,
    paydayDeduction: payout.deduction,
    paydayRemaining: payout.remaining,
    capPercent: active.capPercent,
    optionalCapPercent: optional,
    mandatoryCapPercent: mandatory,
    window: link.earnings_window,
    simDay: link.sim_day,
    completedShifts: active.completedShifts,
    verifiedEarnings: active.verifiedEarnings,
    excludedTips: active.excludedTips,
    excludedBonuses: active.excludedBonuses,
    drawnInWindow: active.drawn,
    capAmount: active.capAmount,
    annualizedPay: annualizedPay(link.hourly_rate),
    livingWageAnnual: LIVING_WAGE_ANNUAL,
    belowLivingWage: isAtOrBelowLivingWage(link.hourly_rate),
    recommendFifty: active.recommendFifty,
    unlockHint: locked ? 'Pay unlocks only after you punch in and out of a shift. You cannot draw earned pay until then.' : null,
    punchHint: PUNCH_HINT,
    previewEmpty: link.preview_empty === 1,
    shifts: shifts.filter((s) => s.sim_month === simMonth).map(toShiftDTO),
    draws: draws
      .filter((d) => d.sim_month === simMonth)
      .map((d) => ({ id: d.id, amount: d.amount, fee: d.fee, dayIndex: d.day_index, settled: d.settled === 1, createdAt: d.created_at })),
    windows,
    connectedJob: connectedJobOf(link, employer),
  }
}

export function seedShifts(batch: Batch, userId: string, simMonth: number, locked: boolean, now: number, hourlyRate = DEMO_HOURLY_RATE) {
  batch.add('DELETE FROM work_shifts WHERE user_id = ? AND sim_month = ?', userId, simMonth)
  const seeds = locked ? DEMO_SHIFT_SEEDS_LOCKED : DEMO_SHIFT_SEEDS
  for (const seed of seeds) {
    const earned = seed.status === 'completed' ? earnedWages(seed.hoursHundredths, hourlyRate) : 0
    const punchedIn = seed.status === 'completed' || seed.status === 'in_progress' ? 1 : 0
    const punchedOut = seed.status === 'completed' ? 1 : 0
    batch.add(
      `INSERT INTO work_shifts (id, user_id, sim_month, day_index, label, start_time, end_time, hours_hundredths, hourly_rate, earned_amount, status, completed_at, punched_in, punched_out, tips_amount, bonus_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('shf'),
      userId,
      simMonth,
      seed.dayIndex,
      seed.label,
      seed.startTime,
      seed.endTime,
      seed.hoursHundredths,
      hourlyRate,
      earned,
      seed.status,
      seed.status === 'completed' ? now : null,
      punchedIn,
      punchedOut,
      seed.tipsAmount,
      seed.bonusAmount,
    )
  }
}

/** Simulated payroll / Open Banking link. No real credentials are collected. */
export async function linkWork(deps: Deps, userId: string, body: WorkLinkBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ connector: string }> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding before linking work.')
    if (snap.user.identity_status !== 'passed') throw invalidState('Complete identity verification before linking work.')
    batch.add(
      `INSERT INTO work_links (user_id, connector, hours_hundredths, hourly_rate, earned, drawn, expected_pay, linked_at, cap_bps, earnings_window, sim_day, preview_empty, shift_sync_method)
       VALUES (?, ?, 0, ?, 0, 0, 0, ?, 5000, 'day', ?, 0, 'demo_connector')
       ON CONFLICT(user_id) DO UPDATE SET connector = excluded.connector, linked_at = excluded.linked_at, preview_empty = 0, sim_day = excluded.sim_day, shift_sync_method = COALESCE(work_links.shift_sync_method, 'demo_connector')`,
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
      `${WORK_CONNECTOR_LABEL[body.connector]} · shifts recorded. Pay unlocks after a punched shift. Lenders never see your employer.`,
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
    return { result: { connector: body.connector }, message: `${WORK_CONNECTOR_LABEL[body.connector]} linked. Punch out of today's shift to unlock day pay.` }
  })
}

export async function setEarnedPrefs(deps: Deps, userId: string, body: EarnedPrefsBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ capPercent: CapPercent; window: EarningsWindow }> => {
    if (!snap.workLink) throw invalidState('Link your work before choosing a withdrawal cap.')
    const mandatory = mandatoryCapPercent(snap.workLink.hourly_rate)
    if (body.capPercent > mandatory) {
      throw new AppError(
        'limit_exceeded',
        mandatory === 50
          ? 'Your annual pay is at or below the living-wage line, so Anytime Pay cannot go above 50%.'
          : `You can choose an optional cap up to ${mandatory}%.`,
      )
    }
    batch.add('UPDATE work_links SET cap_bps = ?, earnings_window = ?, preview_empty = 0 WHERE user_id = ?', body.capPercent * 100, body.window, userId)
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'earned.prefs',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { capPercent: body.capPercent, window: body.window, mandatoryCap: mandatory },
      now,
    })
    return {
      result: { capPercent: body.capPercent, window: body.window },
      message: `Optional cap set to ${body.capPercent}% of verified ${body.window} earnings. The lower of this and your ${mandatory}% hard cap applies.`,
    }
  })
}

/** Demo control: switch hourly rate so both living-wage tiers can be previewed. */
export async function setDemoRate(deps: Deps, userId: string, body: DemoRateBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ hourlyRate: number; mandatoryCapPercent: CapPercent }> => {
    if (!snap.workLink) throw invalidState('Link your work before changing the demo hourly rate.')
    const rate = body.hourlyRate
    const mandatory = mandatoryCapPercent(rate)
    const optional = capPercentFromBps(snap.workLink.cap_bps)
    const nextOptional = optional > mandatory ? mandatory : optional
    batch.add('UPDATE work_links SET hourly_rate = ?, cap_bps = ?, preview_empty = 0 WHERE user_id = ?', rate, nextOptional * 100, userId)
    for (const shift of snap.shifts.filter((s) => s.sim_month === snap.user.sim_month)) {
      const earned = shift.status === 'completed' ? earnedWages(shift.hours_hundredths, rate) : 0
      batch.add('UPDATE work_shifts SET hourly_rate = ?, earned_amount = ? WHERE id = ? AND user_id = ?', rate, earned, shift.id, userId)
    }
    const completed = snap.shifts.filter((s) => s.sim_month === snap.user.sim_month && s.status === 'completed' && s.punched_in === 1 && s.punched_out === 1)
    const total = completed.reduce((a, s) => a + earnedWages(s.hours_hundredths, rate), 0)
    const hours = completed.reduce((a, s) => a + s.hours_hundredths, 0)
    batch.add('UPDATE work_links SET earned = ?, expected_pay = ?, hours_hundredths = ? WHERE user_id = ?', total, total, hours, userId)
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'work.demo_rate',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { hourlyRate: rate, mandatoryCapPercent: mandatory },
      now,
    })
    const tier =
      mandatory === 50
        ? 'Annual pay is at or below the living-wage line, so the hard cap is 50%.'
        : 'Annual pay is above the living-wage line, so you can withdraw up to 75%. We still recommend keeping at least half.'
    return { result: { hourlyRate: rate, mandatoryCapPercent: mandatory }, message: tier }
  })
}

/** Demo control: punch out of a shift so its verified base pay unlocks immediately. */
export async function completeShift(deps: Deps, userId: string, body: ShiftCompleteBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ shiftId: string; earnedAmount: number }> => {
    if (!snap.workLink) throw invalidState('Link your work before completing a shift.')
    const shift = snap.shifts.find((s) => s.id === body.shiftId && s.user_id === userId)
    if (!shift) throw notFound('Shift')
    if (shift.sim_month !== snap.user.sim_month) throw invalidState('That shift is not in the current pay period.')
    if (shift.status === 'completed' && shift.punched_out === 1) throw invalidState('That shift is already completed.')
    if (shift.day_index > snap.workLink.sim_day) throw invalidState('That shift has not started yet.')
    const earned = earnedWages(shift.hours_hundredths, shift.hourly_rate)
    batch.add(
      `UPDATE work_shifts SET status = 'completed', earned_amount = ?, completed_at = ?, punched_in = 1, punched_out = 1 WHERE id = ? AND user_id = ?`,
      earned,
      now,
      shift.id,
      userId,
    )
    batch.add('UPDATE work_links SET preview_empty = 0 WHERE user_id = ?', userId)
    const completed = snap.shifts
      .filter((s) => s.sim_month === snap.user.sim_month && ((s.status === 'completed' && s.punched_out === 1) || s.id === shift.id))
      .map((s) => (s.id === shift.id ? { ...s, status: 'completed' as const, earned_amount: earned, punched_in: 1, punched_out: 1 } : s))
    const total = completed.reduce((a, s) => a + s.earned_amount, 0)
    const hours = completed.reduce((a, s) => a + s.hours_hundredths, 0)
    batch.add('UPDATE work_links SET earned = ?, expected_pay = ?, hours_hundredths = ? WHERE user_id = ?', total, total, hours, userId)
    new ActivityWriter(batch, userId, now, snap.user.currency).add(
      snap.user.sim_month,
      'work_linked',
      'Shift punched out',
      `${shift.label} verified. ${formatMoney(earned, snap.user.currency)} of base pay is now earned. Tips and bonuses wait for payday.`,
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
    return { result: { shiftId: shift.id, earnedAmount: earned }, message: `${shift.label} punched out. Verified base pay is available to draw.` }
  })
}

/** Demo control: show the locked state with no completed shifts in the current window. */
export async function previewEmptyShifts(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ previewEmpty: true }> => {
    if (!snap.workLink) throw invalidState('Link your work before previewing the locked state.')
    batch.add('UPDATE work_links SET preview_empty = 1 WHERE user_id = ?', userId)
    audit(batch, { actorType: 'user', actorId: userId, action: 'shift.preview_empty', requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { previewEmpty: true }, message: 'Previewing no punched shifts. Available pay is £0.00 until a shift is punched out.' }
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
      if (view.completedShifts === 0) throw new AppError('limit_exceeded', 'Pay unlocks only after you punch in and out of a shift.')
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
      const monthEarned = snap.shifts
        .filter((s) => s.sim_month === u.sim_month && shiftCountsForInstantPay(shiftLike(s)))
        .reduce((a, s) => a + s.earned_amount, 0)
      const payout = paydayPayout(monthEarned, link.drawn + body.amount, link.fees_owed + fee)
      new ActivityWriter(batch, userId, now, cur).add(
        u.sim_month,
        'earned_draw',
        'Took out earned pay from the Kalo Pot',
        `${formatMoney(payout.deduction, cur)} will be deducted on payday, including a ${formatMoney(fee, cur)} capped fee. Remaining payout ${formatMoney(payout.remaining, cur)}.`,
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
        message: `${formatMoney(body.amount, cur)} drawn instantly. ${formatMoney(payout.deduction, cur)} will be deducted on payday, including the ${formatMoney(fee, cur)} fee.`,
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
  seedShifts(batch, userId, month + 1, true, now, link.hourly_rate)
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
    `${formatMoney(drawn + fee, currency)} was deducted from this payday, including ${formatMoney(fee, currency)} in capped draw fees. Tips and bonuses are paid with this paycheck.`,
  )
  return drawn
}
