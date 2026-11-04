import type { BasisPoints, MinorUnits } from './money'
import { simpleInterest } from './money'
import type { InstalmentStatus } from './trust'
import { repaymentStats } from './trust'

/**
 * Transparent credit decisioning: a pure function of the Trust Score plus two
 * hard rules. The same tiers are shown to the person before they apply.
 */
export interface CreditTier {
  minScore: number
  limit: MinorUnits
  aprBps: BasisPoints
}

export const CREDIT_TIERS: readonly CreditTier[] = [
  { minScore: 80, limit: 350_00, aprBps: 690 },
  { minScore: 65, limit: 200_00, aprBps: 990 },
  { minScore: 50, limit: 100_00, aprBps: 1490 },
  { minScore: 35, limit: 50_00, aprBps: 1990 },
]
export const CREDIT_MIN_SCORE = 35

export interface CreditDecisionInput {
  score: number
  identityVerified: boolean
  instalmentStatuses: readonly InstalmentStatus[]
}

export interface CreditDecision {
  approved: boolean
  score: number
  limit: MinorUnits
  aprBps: BasisPoints
  reasons: string[]
}

export function decideCredit(input: CreditDecisionInput): CreditDecision {
  const reasons: string[] = []
  const missed = repaymentStats(input.instalmentStatuses).missed
  if (!input.identityVerified) reasons.push('Simulated identity check not completed.')
  if (missed > 0) reasons.push('You have a missed instalment that is still unpaid.')
  if (input.score < CREDIT_MIN_SCORE) reasons.push(`Trust Score ${input.score} is below the minimum of ${CREDIT_MIN_SCORE}.`)
  const tier = CREDIT_TIERS.find((t) => input.score >= t.minScore)
  if (reasons.length || !tier) return { approved: false, score: input.score, limit: 0, aprBps: 0, reasons }
  return {
    approved: true,
    score: input.score,
    limit: tier.limit,
    aprBps: tier.aprBps,
    reasons: [`Trust Score ${input.score} falls in the ${tier.minScore}+ tier.`, 'No missed repayments outstanding.', 'Simulated identity check passed.'],
  }
}

export interface ScheduledInstalment {
  n: number
  dueMonth: number
  amount: MinorUnits
}

export interface RepaymentSchedule {
  principal: MinorUnits
  interest: MinorUnits
  total: MinorUnits
  instalments: ScheduledInstalment[]
}

/**
 * Simple-interest plan with equal monthly instalments. The last instalment
 * absorbs the rounding remainder so the schedule always sums to the total.
 * Instalment k (1-based) is due k months after the drawdown month.
 */
export function buildRepaymentSchedule(principal: MinorUnits, aprBps: BasisPoints, term: number, startMonth: number): RepaymentSchedule {
  const interest = simpleInterest(principal, aprBps, term)
  const total = principal + interest
  const each = Math.floor(total / term)
  const instalments = Array.from({ length: term }, (_, k) => ({
    n: k + 1,
    dueMonth: startMonth + k + 1,
    amount: k === term - 1 ? total - each * (term - 1) : each,
  }))
  return { principal, interest, total, instalments }
}

export interface InstalmentState {
  n: number
  dueMonth: number
  amount: MinorUnits
  paid: MinorUnits
  status: InstalmentStatus
}

/**
 * Early settlement: everything still owed, minus the interest share of any
 * instalment that is not yet due. Returns the amount to pay now and the rebate.
 */
export function settlementQuote(
  drawdown: { principal: MinorUnits; totalRepayable: MinorUnits; term: number },
  instalments: readonly InstalmentState[],
  currentMonth: number,
): { payNow: MinorUnits; outstanding: MinorUnits; rebate: MinorUnits } {
  const interestPerInstalment = (drawdown.totalRepayable - drawdown.principal) / drawdown.term
  let outstanding = 0
  let rebateExact = 0
  for (const i of instalments) {
    const left = i.amount - i.paid
    if (left <= 0) continue
    outstanding += left
    if (i.dueMonth > currentMonth) rebateExact += Math.min(left, interestPerInstalment)
  }
  const rebate = Math.max(0, Math.min(outstanding, Math.round(rebateExact)))
  return { payNow: outstanding - rebate, outstanding, rebate }
}

/** The next instalment to pay: missed ones first (oldest), then the next upcoming. */
export function nextInstalment<T extends InstalmentState>(instalments: readonly T[]): T | undefined {
  return instalments.find((i) => i.status === 'missed') ?? instalments.find((i) => i.status === 'upcoming')
}
