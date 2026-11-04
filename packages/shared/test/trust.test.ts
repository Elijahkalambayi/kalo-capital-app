import { describe, expect, it } from 'vitest'
import { FACTOR_MAX, scoreBand, trustBreakdown, trustScore, type TrustInput } from '../src'

const base: TrustInput = { month: 0, identityVerified: false, savingMonths: [], instalmentStatuses: [], autopay: false, hasActiveDrawdown: false }

describe('Trust Score', () => {
  it('starts a brand-new person at the neutral repayment half only', () => {
    expect(trustScore(base)).toBe(18) // 17.5 rounds to 18
  })

  it('lets a verified saver reach the credit minimum in their first month', () => {
    expect(trustScore({ ...base, identityVerified: true })).toBe(33)
    expect(trustScore({ ...base, identityVerified: true, savingMonths: [0] })).toBe(38)
  })

  it('never leaves 0–100 and every factor respects its max', () => {
    const best: TrustInput = {
      month: 40,
      identityVerified: true,
      savingMonths: [35, 36, 37, 38, 39, 40],
      instalmentStatuses: Array(12).fill('paid'),
      autopay: true,
      hasActiveDrawdown: false,
    }
    const b = trustBreakdown(best)
    expect(b.score).toBe(100)
    for (const f of b.factors) expect(f.points).toBeLessThanOrEqual(FACTOR_MAX[f.key])
    const worst: TrustInput = { ...base, instalmentStatuses: Array(20).fill('missed') }
    expect(trustScore(worst)).toBe(0)
  })

  it('penalises missed instalments and rewards late payment at half credit', () => {
    const onTime = trustScore({ ...base, instalmentStatuses: ['paid', 'paid'] })
    const late = trustScore({ ...base, instalmentStatuses: ['paid', 'paid_late'] })
    const missed = trustScore({ ...base, instalmentStatuses: ['paid', 'missed'] })
    expect(onTime).toBeGreaterThan(late)
    expect(late).toBeGreaterThan(missed)
  })

  it('only counts saving months inside the 6-month window', () => {
    const old = trustScore({ ...base, month: 10, savingMonths: [0, 1, 2] })
    const recent = trustScore({ ...base, month: 10, savingMonths: [8, 9, 10] })
    expect(recent).toBeGreaterThan(old)
  })

  it('bands scores and offers actionable tips', () => {
    expect(scoreBand(85).label).toBe('Excellent')
    expect(scoreBand(34).tone).toBe('low')
    const b = trustBreakdown({ ...base, hasActiveDrawdown: true, instalmentStatuses: ['missed'] })
    expect(b.tips.some((t) => t.includes('identity'))).toBe(true)
    expect(b.tips.some((t) => t.includes('missed'))).toBe(true)
    expect(b.tips.length).toBeLessThanOrEqual(5)
  })
})
