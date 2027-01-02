import { describe, expect, it } from 'vitest'
import {
  CAP_PERCENTS,
  DEMO_HOURLY_RATE,
  DEMO_LOWER_HOURLY_RATE,
  DEMO_SHIFT_SEEDS,
  DEMO_SIM_DAY,
  EARNINGS_WINDOWS,
  LIVING_WAGE_ANNUAL,
  annualizedPay,
  earnedAccessFee,
  earnedFeeForTier,
  earnedFeeNudge,
  earnedFeeTier,
  earnedWages,
  effectiveCapPercent,
  mandatoryCapPercent,
  windowEarnings,
  type CapPercent,
  type DrawLike,
  type EarningsWindow,
  type ShiftLike,
} from '../src'

function roster(completeToday = false, hourlyRate = DEMO_HOURLY_RATE, punchToday = completeToday): ShiftLike[] {
  return DEMO_SHIFT_SEEDS.map((seed, i) => {
    const isToday = seed.dayIndex === DEMO_SIM_DAY
    const status = completeToday && isToday ? 'completed' : seed.status
    const punchedIn = status === 'completed' || status === 'in_progress'
    const punchedOut = status === 'completed' && (!isToday || punchToday)
    return {
      id: `s${i}`,
      dayIndex: seed.dayIndex,
      hoursHundredths: seed.hoursHundredths,
      hourlyRate,
      earnedAmount: status === 'completed' && punchedOut ? earnedWages(seed.hoursHundredths, hourlyRate) : 0,
      status: punchedOut ? status : isToday && completeToday && !punchToday ? 'completed' : status,
      punchedIn,
      punchedOut,
      tipsAmount: seed.tipsAmount,
      bonusAmount: seed.bonusAmount,
    }
  })
}

function stats(
  window: EarningsWindow,
  percent: CapPercent,
  completeToday = false,
  draws: DrawLike[] = [],
  previewEmpty = false,
  hourlyRate = DEMO_HOURLY_RATE,
) {
  return windowEarnings(roster(completeToday, hourlyRate), draws, DEMO_SIM_DAY, window, percent, previewEmpty, hourlyRate)
}

describe('shift-verified earnings and withdrawal caps', () => {
  it("keeps Day pay at £0 until today's shift is punched out", () => {
    const locked = stats('day', 50)
    expect(locked.completedShifts).toBe(0)
    expect(locked.verifiedEarnings).toBe(0)
    expect(locked.available).toBe(0)
  })

  it("unlocks today's verified base pay as soon as the shift is punched out", () => {
    const unlocked = stats('day', 50, true)
    const todayPay = earnedWages(800, DEMO_HOURLY_RATE)
    expect(unlocked.completedShifts).toBe(1)
    expect(unlocked.verifiedEarnings).toBe(todayPay)
    expect(unlocked.available).toBe(Math.floor(todayPay * 0.5))
  })

  it('does not unlock a completed shift that was not punched out', () => {
    const view = windowEarnings(roster(true, DEMO_HOURLY_RATE, false), [], DEMO_SIM_DAY, 'day', 50, false, DEMO_HOURLY_RATE)
    expect(view.completedShifts).toBe(0)
    expect(view.available).toBe(0)
  })

  it('excludes tips and bonuses from instant Anytime Pay', () => {
    const unlocked = stats('day', 50, true)
    const today = DEMO_SHIFT_SEEDS.find((s) => s.dayIndex === DEMO_SIM_DAY)!
    expect(unlocked.excludedTips).toBe(today.tipsAmount)
    expect(unlocked.excludedBonuses).toBe(today.bonusAmount)
    expect(unlocked.verifiedEarnings).toBe(earnedWages(800, DEMO_HOURLY_RATE))
    expect(unlocked.verifiedEarnings).toBeLessThan(unlocked.verifiedEarnings + unlocked.excludedTips)
  })

  it('treats a preview of no punched shifts as £0 available in every window', () => {
    for (const window of EARNINGS_WINDOWS) {
      const preview = stats(window, 75, true, [], true)
      expect(preview.completedShifts).toBe(0)
      expect(preview.verifiedEarnings).toBe(0)
      expect(preview.available).toBe(0)
    }
  })

  it('applies 25%, 50% and 75% caps across Day, Week and Month above the annual threshold', () => {
    expect(annualizedPay(DEMO_HOURLY_RATE)).toBeGreaterThan(LIVING_WAGE_ANNUAL)
    expect(mandatoryCapPercent(DEMO_HOURLY_RATE)).toBe(75)
    for (const window of EARNINGS_WINDOWS) {
      for (const percent of CAP_PERCENTS) {
        const completeToday = window === 'day'
        const view = stats(window, percent, completeToday)
        expect(view.completedShifts).toBeGreaterThan(0)
        expect(view.mandatoryCapPercent).toBe(75)
        expect(view.capPercent).toBe(percent)
        expect(view.recommendFifty).toBe(true)
        expect(view.capAmount).toBe(Math.floor((view.verifiedEarnings * percent) / 100))
        expect(view.available).toBe(view.capAmount)
      }
    }
  })

  it('hard-caps Anytime Pay at 50% at or below the annual living-wage line', () => {
    expect(annualizedPay(DEMO_LOWER_HOURLY_RATE)).toBeLessThanOrEqual(LIVING_WAGE_ANNUAL)
    expect(mandatoryCapPercent(DEMO_LOWER_HOURLY_RATE)).toBe(50)
    expect(effectiveCapPercent(75, DEMO_LOWER_HOURLY_RATE)).toBe(50)
    const view = stats('day', 75, true, [], false, DEMO_LOWER_HOURLY_RATE)
    expect(view.mandatoryCapPercent).toBe(50)
    expect(view.optionalCapPercent).toBe(75)
    expect(view.capPercent).toBe(50)
    expect(view.recommendFifty).toBe(false)
    expect(view.capAmount).toBe(Math.floor(view.verifiedEarnings * 0.5))
  })

  it('uses the lower of the mandatory and optional caps', () => {
    expect(effectiveCapPercent(25, DEMO_HOURLY_RATE)).toBe(25)
    expect(effectiveCapPercent(75, DEMO_HOURLY_RATE)).toBe(75)
    expect(effectiveCapPercent(50, DEMO_LOWER_HOURLY_RATE)).toBe(50)
    const view = stats('day', 25, true)
    expect(view.capPercent).toBe(25)
    expect(view.capAmount).toBe(Math.floor(view.verifiedEarnings * 0.25))
  })

  it('subtracts draws already taken in the selected window', () => {
    const draws: DrawLike[] = [{ amount: 10_00, fee: 20, dayIndex: DEMO_SIM_DAY, settled: false }]
    const view = stats('day', 50, true, draws)
    expect(view.drawn).toBe(10_00)
    expect(view.available).toBe(view.capAmount - 10_00)
  })

  it('never lets available pay go below zero after the cap is used up', () => {
    const unlocked = stats('day', 25, true)
    const draws: DrawLike[] = [{ amount: unlocked.capAmount, fee: 20, dayIndex: DEMO_SIM_DAY, settled: false }]
    expect(stats('day', 25, true, draws).available).toBe(0)
  })

  it('shows the personal cap even when that amount is larger than a small remaining balance', () => {
    const unlocked = stats('day', 50, true)
    expect(unlocked.available).toBe(unlocked.capAmount)
    expect(unlocked.available).toBeGreaterThan(0)
  })

  it('charges pennies on a small pull and never more than £2', () => {
    expect(earnedAccessFee(5_00)).toBe(10)
    expect(earnedAccessFee(15_00)).toBe(30)
    expect(earnedAccessFee(25_00)).toBe(50)
    expect(earnedAccessFee(50_00)).toBe(1_00)
    expect(earnedAccessFee(100_00)).toBe(2_00)
    expect(earnedAccessFee(250_00)).toBe(2_00)
    expect(earnedFeeForTier(100_00, 'regular')).toBe(1_50)
    expect(earnedFeeForTier(100_00, 'lender')).toBe(1_00)
  })

  it('gives regular users 1.5% capped at £1.50 after 3 payday repayments', () => {
    expect(earnedFeeTier({ potContribution: 0, settledDrawCount: 2 })).toBe('standard')
    expect(earnedFeeTier({ potContribution: 0, settledDrawCount: 3 })).toBe('regular')
    expect(earnedAccessFee(5_00, 'regular')).toBe(7)
    expect(earnedAccessFee(15_00, 'regular')).toBe(22)
    expect(earnedAccessFee(100_00, 'regular')).toBe(1_50)
    expect(earnedAccessFee(250_00, 'regular')).toBe(1_50)
    expect(earnedFeeNudge('regular')).toMatch(/Kalo Pot/)
  })

  it('gives Kalo Pot members 1% capped at £1, and the lower rate when both discounts apply', () => {
    expect(earnedFeeTier({ potContribution: 1_00, settledDrawCount: 0 })).toBe('pot_member')
    expect(earnedFeeTier({ potContribution: 1_00, settledDrawCount: 3 })).toBe('pot_member')
    expect(earnedAccessFee(5_00, 'pot_member')).toBe(5)
    expect(earnedAccessFee(15_00, 'pot_member')).toBe(15)
    expect(earnedAccessFee(100_00, 'pot_member')).toBe(1_00)
    expect(earnedAccessFee(250_00, 'pot_member')).toBe(1_00)
    expect(earnedFeeNudge('standard')).toMatch(/1\.5% max £1\.50/)
    expect(earnedFeeNudge('pot_member')).toBeNull()
  })
})
