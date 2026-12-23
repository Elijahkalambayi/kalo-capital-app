import { describe, expect, it } from 'vitest'
import {
  DEMO_HOURLY_RATE,
  DEMO_LOWER_HOURLY_RATE,
  LEARN_DISCLAIMER,
  buildLearnProfile,
  coachAnswerLooksCompliant,
  coachContextFromProfile,
  deterministicCoach,
  earnedFeeForTier,
  learnScenarios,
  sanitizeCoachAnswer,
  simulatePaydaySplit,
  typicalPaydayLoanCost,
} from '../src'

describe('pay-tailored Learn profile', () => {
  it('puts living-wage pay in the starter band with a 50% cap and a £250 buffer', () => {
    const profile = buildLearnProfile({ hourlyRate: DEMO_LOWER_HOURLY_RATE, weeklyHours: 40 })
    expect(profile.bracket).toBe('starter')
    expect(profile.annualizedPay).toBeLessThanOrEqual(25_000_00)
    expect(profile.mandatoryCapPercent).toBe(50)
    expect(profile.recommendFifty).toBe(false)
    expect(profile.bufferTarget).toBe(250_00)
    expect(profile.typicalShiftPay).toBe(88_00)
  })

  it('puts the demo £13.50 rate in the mid-earner band with a 75% cap', () => {
    const profile = buildLearnProfile({ hourlyRate: DEMO_HOURLY_RATE, weeklyHours: 40 })
    expect(profile.bracket).toBe('mid')
    expect(profile.annualizedPay).toBeGreaterThan(25_000_00)
    expect(profile.annualizedPay).toBeLessThanOrEqual(45_000_00)
    expect(profile.mandatoryCapPercent).toBe(75)
    expect(profile.recommendFifty).toBe(true)
    expect(profile.bufferTarget).toBe(400_00)
  })

  it('puts higher hourly pay in the higher-earner band and scales every budget figure', () => {
    const starter = buildLearnProfile({ hourlyRate: 11_00, weeklyHours: 40 })
    const higher = buildLearnProfile({ hourlyRate: 25_00, weeklyHours: 40 })
    expect(higher.bracket).toBe('higher')
    expect(higher.annualizedPay).toBeGreaterThan(45_000_00)
    expect(higher.weeklyPay).toBeGreaterThan(starter.weeklyPay)
    expect(higher.weeklyBudget.rent).toBeGreaterThan(starter.weeklyBudget.rent)
    expect(higher.bufferTarget).toBe(750_00)
    expect(higher.tips.join(' ')).toContain('£25.00')
  })

  it('drops a 20-hour week at £13.50 into the starter cap', () => {
    const profile = buildLearnProfile({ hourlyRate: DEMO_HOURLY_RATE, weeklyHours: 20 })
    expect(profile.annualizedPay).toBe(13_50 * 20 * 52)
    expect(profile.bracket).toBe('starter')
    expect(profile.mandatoryCapPercent).toBe(50)
  })
})

describe('payday split simulator', () => {
  it('shows cash now, a capped fee, payday remainder and payday-loan savings', () => {
    const split = simulatePaydaySplit({ shiftEarnings: 108_00, withdrawPercent: 50, hourlyRate: DEMO_HOURLY_RATE, weeklyHours: 40, feeTier: 'standard' })
    expect(split.cashNow).toBe(54_00)
    expect(split.fee).toBe(earnedFeeForTier(54_00, 'standard'))
    expect(split.fee).toBe(1_08)
    expect(split.paydayDeduction).toBe(55_08)
    expect(split.paydayRemaining).toBe(108_00 - 55_08)
    expect(split.paydayLoanCost).toBe(typicalPaydayLoanCost(54_00))
    expect(split.savedVsPaydayLoan).toBe(split.paydayLoanCost - split.fee)
    expect(split.clamped).toBe(false)
  })

  it('clamps a living-wage take to the mandatory 50% cap', () => {
    const split = simulatePaydaySplit({ shiftEarnings: 88_00, withdrawPercent: 75, hourlyRate: DEMO_LOWER_HOURLY_RATE, weeklyHours: 40 })
    expect(split.capPercent).toBe(50)
    expect(split.withdrawPercent).toBe(50)
    expect(split.clamped).toBe(true)
    expect(split.cashNow).toBe(44_00)
  })

  it('uses the 1% lender fee tier when asked', () => {
    expect(earnedFeeForTier(50_00, 'lender')).toBe(50)
    expect(earnedFeeForTier(200_00, 'lender')).toBe(1_00)
    expect(earnedFeeForTier(50_00, 'regular')).toBe(75)
    expect(earnedFeeForTier(200_00, 'regular')).toBe(1_50)
    const split = simulatePaydaySplit({ shiftEarnings: 100_00, withdrawPercent: 50, hourlyRate: 25_00, feeTier: 'lender' })
    expect(split.fee).toBe(50)
  })
})

describe('pay-tailored scenarios and coach guide', () => {
  it('builds four scenarios whose £ figures follow the profile', () => {
    const low = learnScenarios(buildLearnProfile({ hourlyRate: 11_00, weeklyHours: 40 }))
    const high = learnScenarios(buildLearnProfile({ hourlyRate: 25_00, weeklyHours: 40 }))
    expect(low).toHaveLength(4)
    expect(high).toHaveLength(4)
    expect(low[0]!.prompt).toContain('£11.00')
    expect(high[0]!.prompt).toContain('£25.00')
    expect(low[2]!.title).toContain('£250.00')
    expect(high[2]!.title).toContain('£750.00')
    expect(low[3]!.prompt).toContain('£1.00')
    expect(high[3]!.prompt).toContain('£10.00')
    expect(low.every((s) => s.choices.some((c) => c.correct))).toBe(true)
  })

  it("answers starter chips with the person's pay and the educational disclaimer", () => {
    const ctx = coachContextFromProfile(buildLearnProfile({ hourlyRate: 11_00, weeklyHours: 32 }))
    const safe = deterministicCoach('How much of my shift is safe to take?', ctx)
    expect(safe.topic).toBe('safe-draw')
    expect(safe.answer).toContain('£11.00')
    expect(safe.answer).toContain('50%')
    expect(safe.answer).toContain(LEARN_DISCLAIMER)
    const budget = deterministicCoach('Build me a weekly budget on my pay', ctx)
    expect(budget.topic).toBe('budget')
    expect(budget.answer).toContain('£352.00')
    const fee = deterministicCoach('How do I unlock the 1% fee?', ctx)
    expect(fee.answer).toContain('1%')
    expect(fee.answer).toContain('Capital at risk')
    expect(fee.answer.toLowerCase()).not.toContain('total kalo pot')
  })

  it('rejects coach copy that claims regulation or guaranteed returns', () => {
    expect(coachAnswerLooksCompliant('Kalo is authorised by the FCA.')).toBe(false)
    expect(coachAnswerLooksCompliant('You will get guaranteed returns from the pot.')).toBe(false)
    expect(coachAnswerLooksCompliant('The total pot size is £1,000,000.')).toBe(false)
    const fallback = deterministicCoach('hello', coachContextFromProfile(buildLearnProfile({ hourlyRate: 13_50, weeklyHours: 40 }))).answer
    const cleaned = sanitizeCoachAnswer('Kalo Capital is regulated by the FCA and returns are guaranteed.', fallback)
    expect(cleaned).toBe(fallback)
    expect(coachAnswerLooksCompliant(cleaned)).toBe(true)
    expect(coachAnswerLooksCompliant(LEARN_DISCLAIMER)).toBe(true)
  })
})
