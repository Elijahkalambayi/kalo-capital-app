import { describe, expect, it } from 'vitest'
import {
  creditDrawBody,
  earnedDrawBody,
  earnedPrefsBody,
  demoRateBody,
  learnCoachBody,
  investBody,
  marketplaceListingBody,
  marketplacePayBody,
  onboardingCompleteBody,
  moneyMovementBody,
  potTopUpBody,
  shiftCompleteBody,
  signupBody,
  workLinkBody,
  connectJobBody,
  employerUpsertBody,
  shiftCsvBody,
} from '../src'

describe('Request schemas', () => {
  it('requires prototype acknowledgement, Terms acceptance, and a decent password', () => {
    expect(signupBody.safeParse({ email: 'A@Example.com ', password: 'correct horse', acceptPrototypeTerms: true, acceptTerms: true })).toMatchObject({
      success: true,
      data: { email: 'a@example.com' },
    })
    expect(signupBody.safeParse({ email: 'a@example.com', password: 'short', acceptPrototypeTerms: true, acceptTerms: true }).success).toBe(false)
    expect(signupBody.safeParse({ email: 'a@example.com', password: 'aaaaaaaaaaaa', acceptPrototypeTerms: true, acceptTerms: true }).success).toBe(false)
    expect(signupBody.safeParse({ email: 'a@example.com', password: 'correct horse', acceptPrototypeTerms: false, acceptTerms: true }).success).toBe(false)
    expect(signupBody.safeParse({ email: 'a@example.com', password: 'correct horse', acceptPrototypeTerms: true, acceptTerms: false }).success).toBe(false)
  })

  it('accepts only positive integer minor units and defaults currency to GBP', () => {
    expect(moneyMovementBody.parse({ amount: 100 })).toEqual({ amount: 100, currency: 'GBP' })
    expect(moneyMovementBody.safeParse({ amount: 1.5 }).success).toBe(false)
    expect(moneyMovementBody.safeParse({ amount: -1 }).success).toBe(false)
    expect(moneyMovementBody.safeParse({ amount: 100, currency: 'EUR' }).success).toBe(false)
    expect(investBody.safeParse({ opportunityId: 'x', amount: '100' }).success).toBe(false)
  })

  it('only allows 3 or 6 month terms', () => {
    expect(creditDrawBody.safeParse({ amount: 500, term: 3 }).success).toBe(true)
    expect(creditDrawBody.safeParse({ amount: 500, term: 4 }).success).toBe(false)
  })

  it('accepts pot top-up, work link and earned-pay draws', () => {
    expect(potTopUpBody.safeParse({ amount: 1000, risk: 'balanced' }).success).toBe(true)
    expect(workLinkBody.safeParse({ connector: 'gusto', consent: true }).success).toBe(true)
    expect(workLinkBody.safeParse({ connector: 'gusto', consent: false }).success).toBe(false)
    expect(connectJobBody.safeParse({ inviteCode: 'kalo-demo', consent: true }).success).toBe(true)
    expect(connectJobBody.safeParse({ workEmail: 'sam@northgate-logistics.example', consent: true }).success).toBe(true)
    expect(connectJobBody.safeParse({ consent: true }).success).toBe(false)
    expect(
      employerUpsertBody.safeParse({
        name: 'Northgate Logistics Ltd',
        inviteCode: 'KALO-DEMO',
        workEmailDomain: 'northgate-logistics.example',
        payCycle: 'monthly',
        hourlyRate: 1350,
      }).success,
    ).toBe(true)
    expect(shiftCsvBody.safeParse({ employerId: 'emp_northgate', csv: 'email,date,hours,hourly_rate\n' }).success).toBe(true)
    expect(earnedDrawBody.safeParse({ amount: 2500 }).success).toBe(true)
    expect(earnedPrefsBody.safeParse({ capPercent: 25, window: 'week' }).success).toBe(true)
    expect(earnedPrefsBody.safeParse({ capPercent: 40, window: 'day' }).success).toBe(false)
    expect(earnedPrefsBody.safeParse({ capPercent: 50, window: 'year' }).success).toBe(false)
    expect(shiftCompleteBody.safeParse({ shiftId: 'shf_1' }).success).toBe(true)
    expect(demoRateBody.safeParse({ hourlyRate: 1100 }).success).toBe(true)
    expect(demoRateBody.safeParse({ hourlyRate: 1200 }).success).toBe(false)
    expect(learnCoachBody.safeParse({ question: 'How much of my shift is safe to take?', hourlyRate: 1350, weeklyHours: 40 }).success).toBe(true)
    expect(learnCoachBody.safeParse({ question: 'Hi', email: 'ada@example.test' }).success).toBe(false)
    expect(learnCoachBody.safeParse({ question: '' }).success).toBe(false)
    expect(onboardingCompleteBody.safeParse({ name: 'Ada', roles: ['borrower', 'lender'], risk: 'balanced' }).success).toBe(true)
    expect(onboardingCompleteBody.safeParse({ name: 'Ada', goal: 'invest', risk: 'balanced' }).success).toBe(false)
  })

  it('accepts marketplace pay-in and listing bodies, and rejects banned listing copy', () => {
    expect(marketplacePayBody.safeParse({ productId: 'prd_demo_starter', amount: 100 }).success).toBe(true)
    expect(
      marketplaceListingBody.safeParse({
        name: 'Demo Extra Fund',
        description: 'A made-up fund for the demo marketplace.',
        category: 'investment',
        minAmount: 100,
        feeBps: 0,
        feeFlat: 0,
        costLabel: 'From £1.00 · no fee',
        keyTerms: ['This is not a real fund.'],
        badge: 'Partner',
        status: 'published',
      }).success,
    ).toBe(true)
    expect(
      marketplaceListingBody.safeParse({
        name: 'FCA authorised fund',
        description: 'A made-up fund for the demo marketplace.',
        category: 'investment',
        minAmount: 100,
        feeBps: 0,
        feeFlat: 0,
        costLabel: 'From £1.00 · no fee',
        keyTerms: ['This is not a real fund.'],
        badge: 'Partner',
        status: 'published',
      }).success,
    ).toBe(false)
  })
})
