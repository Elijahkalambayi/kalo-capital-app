import { describe, expect, it } from 'vitest'
import {
  buildRepaymentSchedule,
  CREDIT_TIERS,
  decideCredit,
  parseAmount,
  settlementQuote,
  simpleInterest,
  trustBreakdown,
  trustScore,
  type TrustInput,
} from '@kalo/shared'

const base: TrustInput = { month: 0, identityVerified: false, savingMonths: [], instalmentStatuses: [], autopay: false, hasActiveDrawdown: false }

describe('Trust Score (pure, transparent)', () => {
  it('starts low and is explained factor by factor', () => {
    expect(trustScore(base)).toBe(18) // neutral repayment half (17.5) rounds up
    const b = trustBreakdown({ ...base, identityVerified: true })
    expect(b.factors.map((f) => f.key)).toEqual(['repayment', 'saving', 'age', 'identity'])
    expect(b.score).toBe(trustScore({ ...base, identityVerified: true }))
    expect(b.factors.find((f) => f.key === 'identity')!.points).toBe(15)
  })

  it('is bounded 0..100 and maxes out with a perfect record', () => {
    const perfect: TrustInput = {
      month: 24,
      identityVerified: true,
      savingMonths: [19, 20, 21, 22, 23, 24],
      instalmentStatuses: ['paid', 'paid', 'paid'],
      autopay: true,
      hasActiveDrawdown: false,
    }
    expect(trustScore(perfect)).toBe(100)
    const awful: TrustInput = { ...base, instalmentStatuses: Array(20).fill('missed') }
    expect(trustScore(awful)).toBe(0)
  })

  it('missed instalments cost points; late payments earn half credit', () => {
    const onTime = trustScore({ ...base, identityVerified: true, instalmentStatuses: ['paid', 'paid'] })
    const late = trustScore({ ...base, identityVerified: true, instalmentStatuses: ['paid', 'paid_late'] })
    const missed = trustScore({ ...base, identityVerified: true, instalmentStatuses: ['paid', 'missed'] })
    expect(onTime).toBeGreaterThan(late)
    expect(late).toBeGreaterThan(missed)
  })

  it('saving consistency only counts the rolling 6-month window', () => {
    const recent = trustScore({ ...base, month: 12, savingMonths: [7, 8, 9, 10, 11, 12] })
    const old = trustScore({ ...base, month: 12, savingMonths: [0, 1, 2, 3, 4, 5] })
    expect(recent - old).toBe(30)
  })
})

describe('credit model', () => {
  it('maps score to the published tiers', () => {
    for (const t of CREDIT_TIERS) {
      const d = decideCredit({ score: t.minScore, identityVerified: true, instalmentStatuses: [] })
      expect(d).toMatchObject({ approved: true, limit: t.limit, aprBps: t.aprBps })
    }
    expect(decideCredit({ score: 34, identityVerified: true, instalmentStatuses: [] }).approved).toBe(false)
  })

  it('declines with reasons for unverified identity or a missed instalment', () => {
    const d = decideCredit({ score: 90, identityVerified: false, instalmentStatuses: ['missed'] })
    expect(d.approved).toBe(false)
    expect(d.reasons).toHaveLength(2)
  })

  it('repayment schedules always sum exactly to principal + interest', () => {
    for (const principal of [500, 1001, 5000, 9999, 35000])
      for (const term of [3, 6]) {
        const s = buildRepaymentSchedule(principal, 1990, term, 0)
        expect(s.instalments.reduce((a, i) => a + i.amount, 0)).toBe(s.total)
        expect(s.total).toBe(principal + simpleInterest(principal, 1990, term))
        expect(s.instalments.map((i) => i.dueMonth)).toEqual(Array.from({ length: term }, (_, k) => k + 1))
      }
  })

  it('early settlement rebates interest on instalments not yet due', () => {
    const s = buildRepaymentSchedule(5000, 1990, 3, 0)
    const inst = s.instalments.map((i) => ({ ...i, paid: 0, status: 'upcoming' as const }))
    const q = settlementQuote({ principal: 5000, totalRepayable: s.total, term: 3 }, inst, 0)
    expect(q.outstanding).toBe(s.total)
    expect(q.payNow + q.rebate).toBe(q.outstanding)
    expect(q.rebate).toBeGreaterThan(0)
    expect(q.payNow).toBeGreaterThanOrEqual(5000)
  })
})

describe('money parsing', () => {
  it('parses user input to integer minor units without float error', () => {
    expect(parseAmount('0.29')).toEqual({ ok: true, amount: 29 })
    expect(parseAmount('£1,234.50')).toEqual({ ok: true, amount: 123450 })
    expect(parseAmount('1.005').ok).toBe(false)
    expect(parseAmount('-5').ok).toBe(false)
    expect(parseAmount('abc').ok).toBe(false)
  })
  it('interest is integer half-up', () => {
    expect(simpleInterest(100, 1000, 12)).toBe(10)
    expect(Number.isInteger(simpleInterest(333, 1490, 5))).toBe(true)
  })
})
