import { describe, expect, it } from 'vitest'
import { allocateAutoMatch, earnedAccessFee, earnedWages, loanDisplayTitle, paydayPayout, potStats, publicRefFor, spreadWorkerDraws } from '../src'

describe('Blindfolded pot and earned pay', () => {
  it('builds anonymised loan titles and never needs a borrower name', () => {
    expect(loanDisplayTitle('A-4821')).toBe('Loan #A-4821')
    expect(loanDisplayTitle('A-4821', 2)).toBe('Loan #A-4821 · R2')
    expect(loanDisplayTitle('A-1108', 2, 'Payroll-Backed Earned Wages')).toBe('Payroll-Backed Earned Wages · Verified Hours')
    expect(publicRefFor('bakery-oven', 'A')).toMatch(/^A-\d{4}$/)
  })

  it('splits a top-up across matching verified loans', () => {
    const result = allocateAutoMatch(
      5000,
      100,
      [
        { id: 'a', remaining: 4000, band: 'A', status: 'open' },
        { id: 'b', remaining: 4000, band: 'B', status: 'open' },
        { id: 'c', remaining: 4000, band: 'C', status: 'open' },
      ],
      'balanced',
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.slices.reduce((a, s) => a + s.amount, 0)).toBe(5000)
    expect(result.slices.every((s) => s.opportunityId !== 'c')).toBe(true)
    expect(result.slices.length).toBeGreaterThan(1)
  })

  it('reports live pot utilisation from cash and outstanding draws', () => {
    const stats = potStats({ availableCash: 20_000_00, utilised: 5_000_00, lenderPrincipal: 1_000_00, seedLiquidity: 25_000_00 })
    expect(stats.availableLiquidity).toBe(20_000_00)
    expect(stats.utilisationBps).toBe(2000)
    expect(stats.instantMatch).toBe(true)
  })

  it('shows the payday remainder after an earned-pay draw', () => {
    const earned = earnedWages(3650, 1350)
    expect(earned).toBe(49_275)
    expect(paydayPayout(earned, 50_00)).toEqual({ expectedPay: earned, drawn: 50_00, fees: 0, deduction: 50_00, remaining: earned - 50_00 })
  })

  it('spreads a put-in across anonymised worker draws and prices a capped percentage fee', () => {
    expect(spreadWorkerDraws(100_00).label).toBe('Spread across 20 verified shift draws · about £5.00 each')
    expect(spreadWorkerDraws(25_00).drawCount).toBe(5)
    expect(earnedAccessFee(5_00)).toBe(10)
    expect(earnedAccessFee(15_00)).toBe(30)
    expect(earnedAccessFee(100_00)).toBe(2_00)
    expect(earnedAccessFee(180_00)).toBe(2_00)
    expect(earnedAccessFee(15_00, 'pot_member')).toBe(15)
    expect(paydayPayout(earnedWages(3650, 1350), 15_00, 30).remaining).toBe(49_275 - 15_30)
  })
})
