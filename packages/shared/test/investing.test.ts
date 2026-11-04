import { describe, expect, it } from 'vitest'
import { deterministicBps, isLateThisMonth, matchesRisk, monthlyRepayment, projectedInterest } from '../src'

describe('Investing maths', () => {
  it('returns exactly principal plus projected interest over the term', () => {
    const inv = { principal: 1_01, rateBps: 1240, term: 12, monthsPaid: 0, principalReturned: 0, interestEarned: 0 }
    let principal = 0
    let interest = 0
    for (let m = 0; m < inv.term; m++) {
      const r = monthlyRepayment({ ...inv, monthsPaid: m, principalReturned: principal, interestEarned: interest })
      principal += r.principal
      interest += r.interest
    }
    expect(principal).toBe(inv.principal)
    expect(interest).toBe(projectedInterest(inv.principal, inv.rateBps, inv.term))
  })

  it('is deterministic and band A is never late', () => {
    expect(deterministicBps('x:1')).toBe(deterministicBps('x:1'))
    for (let m = 0; m < 200; m++) expect(isLateThisMonth(`inv${m}`, m, 'A')).toBe(false)
  })

  it('filters by risk appetite', () => {
    expect(matchesRisk('C', 'cautious')).toBe(false)
    expect(matchesRisk('B', 'balanced')).toBe(true)
    expect(matchesRisk('C', 'balanced')).toBe(false)
    expect(matchesRisk('C', null)).toBe(true)
  })
})
