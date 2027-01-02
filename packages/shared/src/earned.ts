import type { MinorUnits } from './money'
import { LIMITS } from './limits'

/** Demo payroll connectors. Names are product labels only — no real payroll credentials are collected. */
export const WORK_CONNECTORS = ['adp', 'workday', 'gusto', 'sage', 'open_banking'] as const
export type WorkConnector = (typeof WORK_CONNECTORS)[number]

export const WORK_CONNECTOR_LABEL: Record<WorkConnector, string> = {
  adp: 'ADP',
  workday: 'Workday',
  gusto: 'Gusto',
  sage: 'Sage',
  open_banking: 'Open Banking',
}

export const SHIFT_STATUSES = ['scheduled', 'in_progress', 'completed'] as const
export type ShiftStatus = (typeof SHIFT_STATUSES)[number]

export const EARNINGS_WINDOWS = ['day', 'week', 'month'] as const
export type EarningsWindow = (typeof EARNINGS_WINDOWS)[number]

export const CAP_PERCENTS = [25, 50, 75] as const
export type CapPercent = (typeof CAP_PERCENTS)[number]

/** Demo "today" inside the simulated month. Day 0 is a Monday, so day 16 is a Wednesday. */
export const DEMO_SIM_DAY = 16
export const DEMO_HOURLY_RATE: MinorUnits = 13_50
/** Lower demo rate used to preview the living-wage mandatory 50% cap. */
export const DEMO_LOWER_HOURLY_RATE: MinorUnits = 11_00

/** Full-time hours used to annualize linked hourly pay. */
export const FULL_TIME_HOURS_PER_YEAR = 40 * 52
/** Illustrative annual living-wage line for the prototype. */
export const LIVING_WAGE_ANNUAL: MinorUnits = 25_000_00

export const EARNED_FEE_BPS = 200
export const EARNED_FEE_CAP: MinorUnits = 2_00
export const EARNED_FEE_REGULAR_BPS = 150
export const EARNED_FEE_REGULAR_CAP: MinorUnits = 1_50
export const EARNED_FEE_POT_BPS = 100
export const EARNED_FEE_POT_CAP: MinorUnits = 1_00
/** Regular-user rate unlocks after this many Anytime Pay takes have been paid back on payday. */
export const REGULAR_USER_SETTLED_DRAWS = 3

export const EARNED_FEE_TIERS = ['standard', 'regular', 'pot_member'] as const
export type EarnedFeeTier = (typeof EARNED_FEE_TIERS)[number]

export const EARNED_FEE_TIER: Record<EarnedFeeTier, { bps: number; cap: MinorUnits; label: string }> = {
  standard: { bps: EARNED_FEE_BPS, cap: EARNED_FEE_CAP, label: 'Standard rate: 2% (max £2)' },
  regular: { bps: EARNED_FEE_REGULAR_BPS, cap: EARNED_FEE_REGULAR_CAP, label: 'Regular user rate: 1.5% (max £1.50)' },
  pot_member: { bps: EARNED_FEE_POT_BPS, cap: EARNED_FEE_POT_CAP, label: 'Kalo Pot member rate: 1% (max £1)' },
}

export const EARNED_FEE_RULE =
  'Standard fee is 2% (max £2). Regular user rate is 1.5% (max £1.50) after 3 Anytime Pay takes have been paid back on payday. If you currently have money in the Kalo Pot, the fee is 1% (max £1). If both discounts apply, you get the lower rate.'

export const EARNED_FEE_STANDARD_NUDGE = 'Use Kalo regularly for 1.5% max £1.50, or put money in the Kalo Pot to unlock 1% max £1'

/**
 * Lowest matching Anytime Pay fee tier.
 * Kalo Pot member: active lender balance is above £0.
 * Regular user: 3 or more Anytime Pay draws have been paid back on payday.
 */
export function earnedFeeTier(input: { potContribution: MinorUnits; settledDrawCount: number }): EarnedFeeTier {
  if (input.potContribution > 0) return 'pot_member'
  if (input.settledDrawCount >= REGULAR_USER_SETTLED_DRAWS) return 'regular'
  return 'standard'
}

export function earnedFeeNudge(tier: EarnedFeeTier): string | null {
  if (tier === 'standard') return EARNED_FEE_STANDARD_NUDGE
  if (tier === 'regular') return 'Put money in the Kalo Pot to unlock 1% max £1'
  return null
}

export function settledEarnedDrawCount(draws: readonly { settled: boolean }[]): number {
  return draws.filter((d) => d.settled).length
}

/** Anytime Pay fee tiers. Live draws still use the standard capped 2% unless a later change wires the lower tiers. */
export const FEE_TIERS = ['standard', 'regular', 'lender'] as const
export type FeeTier = (typeof FEE_TIERS)[number]

export const FEE_TIER_RULES: Record<FeeTier, { bps: number; cap: MinorUnits; percentLabel: string; capLabel: string; title: string }> = {
  standard: { bps: 200, cap: 2_00, percentLabel: '2%', capLabel: '£2', title: 'Standard' },
  regular: { bps: 150, cap: 1_50, percentLabel: '1.5%', capLabel: '£1.50', title: 'Regular on-time' },
  lender: { bps: 100, cap: 1_00, percentLabel: '1%', capLabel: '£1', title: 'Active Kalo Pot lender' },
}

export interface ShiftLike {
  id: string
  dayIndex: number
  hoursHundredths: number
  hourlyRate: MinorUnits
  earnedAmount: MinorUnits
  status: ShiftStatus
  punchedIn?: boolean
  punchedOut?: boolean
  tipsAmount?: MinorUnits
  bonusAmount?: MinorUnits
}

export interface DrawLike {
  amount: MinorUnits
  fee: MinorUnits
  dayIndex: number
  settled: boolean
}

export interface DemoShiftSeed {
  label: string
  dayIndex: number
  startTime: string
  endTime: string
  hoursHundredths: number
  status: ShiftStatus
  tipsAmount: MinorUnits
  bonusAmount: MinorUnits
}

/**
 * Simulated roster for one pay month.
 * Earlier days are already completed so Week and Month have history.
 * Today starts in progress, so the Day window stays locked until that shift is punched out.
 * Tips and bonuses are shown but never counted toward instant Anytime Pay.
 */
export const DEMO_SHIFT_SEEDS: readonly DemoShiftSeed[] = [
  {
    label: 'Shift · earlier this month',
    dayIndex: 2,
    startTime: '09:00',
    endTime: '17:00',
    hoursHundredths: 800,
    status: 'completed',
    tipsAmount: 8_00,
    bonusAmount: 0,
  },
  {
    label: 'Shift · last week',
    dayIndex: 9,
    startTime: '09:00',
    endTime: '16:30',
    hoursHundredths: 750,
    status: 'completed',
    tipsAmount: 6_50,
    bonusAmount: 0,
  },
  { label: 'Shift · Monday', dayIndex: 14, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'completed', tipsAmount: 5_00, bonusAmount: 0 },
  {
    label: 'Shift · Tuesday',
    dayIndex: 15,
    startTime: '09:00',
    endTime: '16:30',
    hoursHundredths: 750,
    status: 'completed',
    tipsAmount: 4_00,
    bonusAmount: 10_00,
  },
  { label: 'Shift · today', dayIndex: 16, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'in_progress', tipsAmount: 7_00, bonusAmount: 0 },
  { label: 'Shift · Thursday', dayIndex: 17, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'scheduled', tipsAmount: 0, bonusAmount: 0 },
  { label: 'Shift · Friday', dayIndex: 18, startTime: '09:00', endTime: '14:30', hoursHundredths: 550, status: 'scheduled', tipsAmount: 0, bonusAmount: 0 },
]

/** Fresh month after payday: nothing is completed yet, so pay stays locked. */
export const DEMO_SHIFT_SEEDS_LOCKED: readonly DemoShiftSeed[] = DEMO_SHIFT_SEEDS.map((s) => ({
  ...s,
  status: s.dayIndex === DEMO_SIM_DAY ? 'in_progress' : s.dayIndex < DEMO_SIM_DAY ? 'scheduled' : s.status,
}))

export function earnedWages(hoursHundredths: number, hourlyRate: MinorUnits): MinorUnits {
  return Math.floor((hoursHundredths * hourlyRate) / 100)
}

export function annualizedPay(hourlyRate: MinorUnits): MinorUnits {
  return hourlyRate * FULL_TIME_HOURS_PER_YEAR
}

export function isAtOrBelowLivingWage(hourlyRate: MinorUnits): boolean {
  return annualizedPay(hourlyRate) <= LIVING_WAGE_ANNUAL
}

/** Hard cap from annualized pay: 50% at or below the living-wage line, otherwise 75%. */
export function mandatoryCapPercent(hourlyRate: MinorUnits): CapPercent {
  return isAtOrBelowLivingWage(hourlyRate) ? 50 : 75
}

export function effectiveCapPercent(optionalCap: CapPercent, hourlyRate: MinorUnits): CapPercent {
  return Math.min(optionalCap, mandatoryCapPercent(hourlyRate)) as CapPercent
}

export function allowedOptionalCaps(hourlyRate: MinorUnits): CapPercent[] {
  const mandatory = mandatoryCapPercent(hourlyRate)
  return CAP_PERCENTS.filter((cap): cap is CapPercent => cap <= mandatory)
}

export function capBps(percent: CapPercent): number {
  return percent * 100
}

export function capPercentFromBps(bps: number): CapPercent {
  if (bps === 2500 || bps === 7500) return (bps / 100) as CapPercent
  return 50
}

/** Monday-start week containing `dayIndex`. */
export function weekStart(dayIndex: number): number {
  return dayIndex - (dayIndex % 7)
}

export function shiftInWindow(dayIndex: number, today: number, window: EarningsWindow): boolean {
  if (dayIndex > today) return false
  if (window === 'day') return dayIndex === today
  if (window === 'week') return dayIndex >= weekStart(today)
  return true
}

export function shiftCountsForInstantPay(shift: ShiftLike): boolean {
  const punched = shift.punchedIn !== false && shift.punchedOut !== false
  return shift.status === 'completed' && punched
}

export interface WindowEarnings {
  completedShifts: number
  hoursHundredths: number
  verifiedEarnings: MinorUnits
  excludedTips: MinorUnits
  excludedBonuses: MinorUnits
  drawn: MinorUnits
  fees: MinorUnits
  optionalCapPercent: CapPercent
  mandatoryCapPercent: CapPercent
  capPercent: CapPercent
  capAmount: MinorUnits
  available: MinorUnits
  recommendFifty: boolean
}

/**
 * Available pay is earned only from punch-verified completed shifts in the selected window.
 * Tips and bonuses are excluded. The effective cap is the lower of the mandatory and optional caps.
 */
export function windowEarnings(
  shifts: readonly ShiftLike[],
  draws: readonly DrawLike[],
  today: number,
  window: EarningsWindow,
  optionalCap: CapPercent,
  previewEmpty = false,
  hourlyRate: MinorUnits = DEMO_HOURLY_RATE,
): WindowEarnings {
  const inWindow = shifts.filter((s) => shiftInWindow(s.dayIndex, today, window))
  const completed = previewEmpty ? [] : inWindow.filter(shiftCountsForInstantPay)
  const verifiedEarnings = completed.reduce((a, s) => a + s.earnedAmount, 0)
  const hoursHundredths = completed.reduce((a, s) => a + s.hoursHundredths, 0)
  const excludedTips = previewEmpty ? 0 : inWindow.reduce((a, s) => a + (s.tipsAmount ?? 0), 0)
  const excludedBonuses = previewEmpty ? 0 : inWindow.reduce((a, s) => a + (s.bonusAmount ?? 0), 0)
  const openDraws = draws.filter((d) => !d.settled && shiftInWindow(d.dayIndex, today, window))
  const drawn = openDraws.reduce((a, d) => a + d.amount, 0)
  const fees = openDraws.reduce((a, d) => a + d.fee, 0)
  const mandatory = mandatoryCapPercent(hourlyRate)
  const effective = effectiveCapPercent(optionalCap, hourlyRate)
  const capAmount = Math.floor((verifiedEarnings * capBps(effective)) / 10_000)
  const raw = completed.length === 0 ? 0 : Math.max(0, capAmount - drawn)
  return {
    completedShifts: completed.length,
    hoursHundredths,
    verifiedEarnings,
    excludedTips,
    excludedBonuses,
    drawn,
    fees,
    optionalCapPercent: optionalCap,
    mandatoryCapPercent: mandatory,
    capPercent: effective,
    capAmount,
    available: Math.max(0, Math.min(raw, LIMITS.maxWallet)),
    recommendFifty: !isAtOrBelowLivingWage(hourlyRate),
  }
}

/** @deprecated Window caps replaced the fixed 50% / £200 rule. Kept for older call sites during the transition. */
export function earnedAvailable(earned: MinorUnits, drawn: MinorUnits): MinorUnits {
  const cap = Math.floor((earned * 5000) / 10_000)
  return Math.max(0, Math.min(cap - drawn, LIMITS.maxWallet))
}

/**
 * Draw fee: a capped percentage of the amount. Standard is 2% (max £2).
 * Regular users pay 1.5% (max £1.50). Kalo Pot members pay 1% (max £1).
 * A small pull costs a few pence. This is not compounding interest.
 */
export function earnedAccessFee(amount: MinorUnits, tier: EarnedFeeTier = 'standard'): MinorUnits {
  if (amount <= 0) return 0
  const rate = EARNED_FEE_TIER[tier]
  return Math.min(rate.cap, Math.max(1, Math.floor((amount * rate.bps) / 10_000)))
}

/** Draw fee for a named Learn tier. `lender` maps to the live Kalo Pot member rate. */
export function earnedFeeForTier(amount: MinorUnits, tier: FeeTier | EarnedFeeTier = 'standard'): MinorUnits {
  const mapped: EarnedFeeTier = tier === 'lender' ? 'pot_member' : tier
  return earnedAccessFee(amount, mapped)
}

/** Education helper: pot lenders see 1%; regular on-time users see 1.5%. Lower rate wins. */
export function feeTierFromActivity(opts: { hasPotBalance: boolean; regularOnTime?: boolean }): FeeTier {
  if (opts.hasPotBalance) return 'lender'
  if (opts.regularOnTime) return 'regular'
  return 'standard'
}

export function paydayPayout(
  expectedPay: MinorUnits,
  drawn: MinorUnits,
  fees: MinorUnits = 0,
): { expectedPay: MinorUnits; drawn: MinorUnits; fees: MinorUnits; deduction: MinorUnits; remaining: MinorUnits } {
  const deduction = Math.max(0, drawn) + Math.max(0, fees)
  return { expectedPay, drawn, fees, deduction, remaining: Math.max(0, expectedPay - deduction) }
}
