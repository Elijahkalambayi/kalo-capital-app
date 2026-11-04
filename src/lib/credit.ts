import type { Pence } from './money'
import type { UserData, Drawdown, Instalment } from './types'
import { repaymentStats, trustScore } from './trust'

/** Transparent limit tiers. The decision is a pure function of the Trust Score. */
export const TIERS: { min: number; limit: Pence; apr: number }[] = [
  { min: 80, limit: 35000, apr: 0.069 },
  { min: 65, limit: 20000, apr: 0.099 },
  { min: 50, limit: 10000, apr: 0.149 },
  { min: 35, limit: 5000, apr: 0.199 },
]
export const MIN_SCORE = 35
export const TERMS = [3, 6] as const

export interface Decision {
  approved: boolean
  score: number
  limit: Pence
  apr: number
  reasons: string[]
}

export function decide(d: UserData): Decision {
  const score = trustScore(d)
  const r = repaymentStats(d)
  const reasons: string[] = []
  if (d.profile.idCheck !== 'passed') reasons.push('Simulated identity check not completed.')
  if (r.missed > 0) reasons.push('You have a missed instalment that is still unpaid.')
  if (score < MIN_SCORE) reasons.push(`Trust Score ${score} is below the minimum of ${MIN_SCORE}.`)
  if (reasons.length) return { approved: false, score, limit: 0, apr: 0, reasons }
  const tier = TIERS.find((t) => score >= t.min)!
  return {
    approved: true,
    score,
    limit: tier.limit,
    apr: tier.apr,
    reasons: [`Trust Score ${score} falls in the ${tier.min}+ tier.`, 'No missed repayments outstanding.', 'Simulated identity check passed.'],
  }
}

export function outstanding(dd: Drawdown): Pence {
  return dd.schedule.reduce((a, i) => a + (i.amount - i.paid), 0)
}

export function activeDrawdown(d: UserData): Drawdown | undefined {
  return d.credit.drawdowns.find((x) => x.status === 'active')
}

/** Simple-interest instalment plan, equal monthly payments; last one absorbs rounding. */
export function buildSchedule(principal: Pence, apr: number, term: number, startMonth: number): { total: Pence; schedule: Instalment[] } {
  const total = Math.round(principal * (1 + (apr * term) / 12))
  const each = Math.floor(total / term)
  const schedule: Instalment[] = Array.from({ length: term }, (_, k) => ({
    n: k + 1,
    dueMonth: startMonth + k + 1,
    amount: k === term - 1 ? total - each * (term - 1) : each,
    paid: 0,
    status: 'upcoming' as const,
  }))
  return { total, schedule }
}
