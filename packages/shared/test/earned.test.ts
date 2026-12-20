import { describe, expect, it } from 'vitest'
import {
  CAP_PERCENTS,
  DEMO_HOURLY_RATE,
  DEMO_SHIFT_SEEDS,
  DEMO_SIM_DAY,
  EARNINGS_WINDOWS,
  earnedWages,
  windowEarnings,
  type CapPercent,
  type DrawLike,
  type EarningsWindow,
  type ShiftLike,
} from '../src'

const POT = 1_000_000_00

function roster(completeToday = false): ShiftLike[] {
  return DEMO_SHIFT_SEEDS.map((seed, i) => {
    const status = completeToday && seed.dayIndex === DEMO_SIM_DAY ? 'completed' : seed.status
    return {
      id: `s${i}`,
      dayIndex: seed.dayIndex,
      hoursHundredths: seed.hoursHundredths,
      hourlyRate: DEMO_HOURLY_RATE,
      earnedAmount: status === 'completed' ? earnedWages(seed.hoursHundredths, DEMO_HOURLY_RATE) : 0,
      status,
    }
  })
}

function stats(window: EarningsWindow, percent: CapPercent, completeToday = false, draws: DrawLike[] = [], previewEmpty = false) {
  return windowEarnings(roster(completeToday), draws, DEMO_SIM_DAY, window, percent, POT, previewEmpty)
}

describe('shift-verified earnings and withdrawal caps', () => {
  it("keeps Day pay at £0 until today's shift is completed", () => {
    const locked = stats('day', 50)
    expect(locked.completedShifts).toBe(0)
    expect(locked.verifiedEarnings).toBe(0)
    expect(locked.available).toBe(0)
  })

  it("unlocks today's verified pay as soon as the shift is completed", () => {
    const unlocked = stats('day', 50, true)
    const todayPay = earnedWages(800, DEMO_HOURLY_RATE)
    expect(unlocked.completedShifts).toBe(1)
    expect(unlocked.verifiedEarnings).toBe(todayPay)
    expect(unlocked.available).toBe(Math.floor(todayPay * 0.5))
  })

  it('treats a preview of no completed shifts as £0 available in every window', () => {
    for (const window of EARNINGS_WINDOWS) {
      const preview = stats(window, 75, true, [], true)
      expect(preview.completedShifts).toBe(0)
      expect(preview.verifiedEarnings).toBe(0)
      expect(preview.available).toBe(0)
    }
  })

  it('applies 25%, 50% and 75% caps across Day, Week and Month', () => {
    for (const window of EARNINGS_WINDOWS) {
      for (const percent of CAP_PERCENTS) {
        const completeToday = window === 'day'
        const view = stats(window, percent, completeToday)
        expect(view.completedShifts).toBeGreaterThan(0)
        expect(view.capAmount).toBe(Math.floor((view.verifiedEarnings * percent) / 100))
        expect(view.available).toBe(view.capAmount)
      }
    }
  })

  it('subtracts draws already taken in the selected window', () => {
    const draws: DrawLike[] = [{ amount: 10_00, fee: 2_00, dayIndex: DEMO_SIM_DAY, settled: false }]
    const view = stats('day', 50, true, draws)
    expect(view.drawn).toBe(10_00)
    expect(view.available).toBe(view.capAmount - 10_00)
  })

  it('never lets available pay go below zero after the cap is used up', () => {
    const unlocked = stats('day', 25, true)
    const draws: DrawLike[] = [{ amount: unlocked.capAmount, fee: 2_00, dayIndex: DEMO_SIM_DAY, settled: false }]
    expect(stats('day', 25, true, draws).available).toBe(0)
  })
})
