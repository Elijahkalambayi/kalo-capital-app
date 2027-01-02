import { describe, expect, it } from 'vitest'
import { listingCopyProblem, logoInitials, marketplaceCostLabel, marketplaceDisclaimers, marketplaceFee, marketplaceNet } from '../src'

describe('marketplace maths and copy', () => {
  it('takes fees in integer pence and leaves a positive net', () => {
    expect(marketplaceFee(1000, 0, 0)).toBe(0)
    expect(marketplaceFee(1000, 50, 0)).toBe(5)
    expect(marketplaceFee(499, 0, 50)).toBe(50)
    expect(marketplaceNet(1000, 50, 0)).toBe(995)
  })

  it('labels cost in plain English', () => {
    expect(marketplaceCostLabel(100, 0, 0)).toBe('From £1.00 · no fee')
    expect(marketplaceCostLabel(500, 50, 0)).toBe('From £5.00 · 0.5% fee')
  })

  it('uses the required demo disclaimers', () => {
    expect(marketplaceDisclaimers('investment').join(' ')).toMatch(/Capital at risk/)
    expect(marketplaceDisclaimers('investment').join(' ')).toMatch(/Not financial advice/)
    expect(marketplaceDisclaimers('insurance').join(' ')).toMatch(/provided by the partner, not by Kalo/)
  })

  it('rejects authorisation claims, promised returns and real brand names', () => {
    expect(listingCopyProblem('Demo Starter Fund')).toBeNull()
    expect(listingCopyProblem('FCA authorised fund')).toMatch(/plain demo wording/)
    expect(listingCopyProblem('Guaranteed returns')).toMatch(/plain demo wording/)
    expect(listingCopyProblem('Pay into Aviva')).toMatch(/plain demo wording/)
  })

  it('builds logo initials from the partner name', () => {
    expect(logoInitials('Demo Invest Co')).toBe('DI')
    expect(logoInitials('Kalo')).toBe('KA')
  })
})
