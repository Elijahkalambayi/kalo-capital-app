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

export interface ShiftLike {
  id: string
  dayIndex: number
  hoursHundredths: number
  hourlyRate: MinorUnits
  earnedAmount: MinorUnits
  status: ShiftStatus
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
}

/**
 * Simulated roster for one pay month.
 * Earlier days are already completed so Week and Month have history.
 * Today starts in progress, so the Day window stays locked until that shift is completed.
 */
export const DEMO_SHIFT_SEEDS: readonly DemoShiftSeed[] = [
  { label: 'Shift · earlier this month', dayIndex: 2, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'completed' },
  { label: 'Shift · last week', dayIndex: 9, startTime: '09:00', endTime: '16:30', hoursHundredths: 750, status: 'completed' },
  { label: 'Shift · Monday', dayIndex: 14, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'completed' },
  { label: 'Shift · Tuesday', dayIndex: 15, startTime: '09:00', endTime: '16:30', hoursHundredths: 750, status: 'completed' },
  { label: 'Shift · today', dayIndex: 16, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'in_progress' },
  { label: 'Shift · Thursday', dayIndex: 17, startTime: '09:00', endTime: '17:00', hoursHundredths: 800, status: 'scheduled' },
  { label: 'Shift · Friday', dayIndex: 18, startTime: '09:00', endTime: '14:30', hoursHundredths: 550, status: 'scheduled' },
]

/** Fresh month after payday: nothing is completed yet, so pay stays locked. */
export const DEMO_SHIFT_SEEDS_LOCKED: readonly DemoShiftSeed[] = DEMO_SHIFT_SEEDS.map((s) => ({
  ...s,
  status: s.dayIndex === DEMO_SIM_DAY ? 'in_progress' : s.dayIndex < DEMO_SIM_DAY ? 'scheduled' : s.status,
}))

export function earnedWages(hoursHundredths: number, hourlyRate: MinorUnits): MinorUnits {
  return Math.floor((hoursHundredths * hourlyRate) / 100)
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

export interface WindowEarnings {
  completedShifts: number
  hoursHundredths: number
  verifiedEarnings: MinorUnits
  drawn: MinorUnits
  fees: MinorUnits
  capPercent: CapPercent
  capAmount: MinorUnits
  available: MinorUnits
}

/**
 * Available pay is earned only from completed shifts in the selected window.
 * available = max(0, verified earnings × cap − already drawn), then limited by pot cash.
 */
export function windowEarnings(
  shifts: readonly ShiftLike[],
  draws: readonly DrawLike[],
  today: number,
  window: EarningsWindow,
  percent: CapPercent,
  potCash: MinorUnits,
  previewEmpty = false,
): WindowEarnings {
  const inWindow = shifts.filter((s) => shiftInWindow(s.dayIndex, today, window))
  const completed = previewEmpty ? [] : inWindow.filter((s) => s.status === 'completed')
  const verifiedEarnings = completed.reduce((a, s) => a + s.earnedAmount, 0)
  const hoursHundredths = completed.reduce((a, s) => a + s.hoursHundredths, 0)
  const openDraws = draws.filter((d) => !d.settled && shiftInWindow(d.dayIndex, today, window))
  const drawn = openDraws.reduce((a, d) => a + d.amount, 0)
  const fees = openDraws.reduce((a, d) => a + d.fee, 0)
  const capAmount = Math.floor((verifiedEarnings * capBps(percent)) / 10_000)
  const raw = completed.length === 0 ? 0 : Math.max(0, capAmount - drawn)
  return {
    completedShifts: completed.length,
    hoursHundredths,
    verifiedEarnings,
    drawn,
    fees,
    capPercent: percent,
    capAmount,
    available: Math.max(0, Math.min(raw, potCash, LIMITS.maxWallet)),
  }
}

/** @deprecated Window caps replaced the fixed 50% / £200 rule. Kept for older call sites during the transition. */
export function earnedAvailable(earned: MinorUnits, drawn: MinorUnits, potCash: MinorUnits): MinorUnits {
  const cap = Math.floor((earned * 5000) / 10_000)
  return Math.max(0, Math.min(cap - drawn, potCash, LIMITS.maxWallet))
}

/**
 * Flat access fee for one earned-pay draw. This is a fixed charge, not interest.
 * £2.00 up to £50, £2.50 up to £150, otherwise £3.00.
 */
export function earnedAccessFee(amount: MinorUnits): MinorUnits {
  if (amount <= 0) return 0
  if (amount <= 50_00) return 2_00
  if (amount <= 150_00) return 2_50
  return 3_00
}

export function paydayPayout(
  expectedPay: MinorUnits,
  drawn: MinorUnits,
  fees: MinorUnits = 0,
): { expectedPay: MinorUnits; drawn: MinorUnits; fees: MinorUnits; deduction: MinorUnits; remaining: MinorUnits } {
  const deduction = Math.max(0, drawn) + Math.max(0, fees)
  return { expectedPay, drawn, fees, deduction, remaining: Math.max(0, expectedPay - deduction) }
}
