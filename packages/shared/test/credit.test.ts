import { describe, expect, it } from 'vitest'
import { CREDIT_TIERS, buildRepaymentSchedule, decideCredit, nextInstalment, settlementQuote, type InstalmentState } from '../src'

describe('Credit decisioning', () => {
  it('declines without identity, with a missed instalment, or below the minimum score', () => {
    expect(decideCredit({ score: 90, identityVerified: false, instalmentStatuses: [] }).approved).toBe(false)
    expect(decideCredit({ score: 90, identityVerified: true, instalmentStatuses: ['missed'] }).approved).toBe(false)
    const low = decideCredit({ score: 34, identityVerified: true, instalmentStatuses: [] })
    expect(low.approved).toBe(false)
    expect(low.reasons[0]).toMatch(/below the minimum/)
  })

  it('maps each score to exactly the published tier', () => {
    for (const tier of CREDIT_TIERS) {
      const d = decideCredit({ score: tier.minScore, identityVerified: true, instalmentStatuses: ['paid'] })
      expect(d).toMatchObject({ approved: true, limit: tier.limit, aprBps: tier.aprBps })
    }
  })
})

describe('Repayment schedules', () => {
  it('matches the representative example exactly', () => {
    const s = buildRepaymentSchedule(50_00, 1990, 3, 0)
    expect(s.total).toBe(52_49)
    expect(s.instalments.map((i) => i.amount)).toEqual([17_49, 17_49, 17_51])
    expect(s.instalments.map((i) => i.dueMonth)).toEqual([1, 2, 3])
  })

  it('always sums to the total for many principals, rates and terms', () => {
    for (let p = 5_00; p <= 350_00; p += 1_37) {
      for (const apr of [690, 990, 1490, 1990]) {
        for (const term of [3, 6]) {
          const s = buildRepaymentSchedule(p, apr, term, 4)
          expect(s.instalments.reduce((a, i) => a + i.amount, 0)).toBe(s.total)
          expect(s.instalments.every((i) => Number.isInteger(i.amount) && i.amount > 0)).toBe(true)
        }
      }
    }
  })

  it('rebates only unearned interest on early settlement', () => {
    const s = buildRepaymentSchedule(60_00, 1990, 6, 0)
    const inst: InstalmentState[] = s.instalments.map((i) => ({ ...i, paid: 0, status: 'upcoming' }))
    const atStart = settlementQuote({ principal: 60_00, totalRepayable: s.total, term: 6 }, inst, 0)
    expect(atStart.payNow).toBe(60_00) // all interest is future interest
    expect(atStart.payNow + atStart.rebate).toBe(atStart.outstanding)
    const later = settlementQuote({ principal: 60_00, totalRepayable: s.total, term: 6 }, inst, 3)
    expect(later.payNow).toBeGreaterThan(atStart.payNow)
  })

  it('pays missed instalments before upcoming ones', () => {
    const inst: InstalmentState[] = [
      { n: 1, dueMonth: 1, amount: 10, paid: 10, status: 'paid' },
      { n: 2, dueMonth: 2, amount: 10, paid: 0, status: 'missed' },
      { n: 3, dueMonth: 3, amount: 10, paid: 0, status: 'upcoming' },
    ]
    expect(nextInstalment(inst)?.n).toBe(2)
  })
})
