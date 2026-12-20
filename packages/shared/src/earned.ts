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

/** Share of verified earned wages a worker may access before payday. */
export const EARNED_ACCESS_BPS = 5000 // 50%
export const EARNED_DRAW_CAP: MinorUnits = 200_00

export interface DemoWorkProfile {
  hoursHundredths: number
  hourlyRate: MinorUnits
  shifts: { label: string; hoursHundredths: number }[]
}

/** Simulated verified work for the prototype. Same figures for every demo connector. */
export const DEMO_WORK: DemoWorkProfile = {
  hoursHundredths: 3650, // 36.5 hours
  hourlyRate: 13_50,
  shifts: [
    { label: 'Verified shift · Mon', hoursHundredths: 800 },
    { label: 'Verified shift · Tue', hoursHundredths: 750 },
    { label: 'Verified shift · Wed', hoursHundredths: 800 },
    { label: 'Verified shift · Thu', hoursHundredths: 800 },
    { label: 'Verified shift · Fri', hoursHundredths: 550 },
  ],
}

export function earnedWages(hoursHundredths: number, hourlyRate: MinorUnits): MinorUnits {
  return Math.floor((hoursHundredths * hourlyRate) / 100)
}

export function earnedAvailable(earned: MinorUnits, drawn: MinorUnits, potCash: MinorUnits): MinorUnits {
  const cap = Math.min(EARNED_DRAW_CAP, Math.floor((earned * EARNED_ACCESS_BPS) / 10_000))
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
