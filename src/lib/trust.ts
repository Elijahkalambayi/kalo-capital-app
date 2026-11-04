import type { UserData, Instalment } from './types'

/**
 * Transparent, rules-based Trust Score (0–100). Every point is attributable
 * to one of four factors, so users can see exactly why their score moved.
 * This is a demo model, not a credit-reference score.
 */
export interface Factor {
  key: 'repayment' | 'saving' | 'age' | 'identity'
  label: string
  points: number
  max: number
  detail: string
}

export const FACTOR_MAX = { repayment: 35, saving: 30, age: 20, identity: 15 } as const
export const SAVING_WINDOW = 6
export const AGE_FULL_MONTHS = 12

export function allInstalments(d: UserData): Instalment[] {
  return d.credit.drawdowns.flatMap((dd) => dd.schedule)
}

export function repaymentStats(d: UserData) {
  const all = allInstalments(d)
  const onTime = all.filter((i) => i.status === 'paid').length
  const late = all.filter((i) => i.status === 'paid-late').length
  const missed = all.filter((i) => i.status === 'missed').length
  return { onTime, late, missed, resolved: onTime + late + missed }
}

export function savingMonthsInWindow(d: UserData): number {
  const from = d.month - (SAVING_WINDOW - 1)
  return new Set(d.savingMonths.filter((m) => m >= from && m <= d.month)).size
}

export function factors(d: UserData): Factor[] {
  const r = repaymentStats(d)
  let repay: number
  let repayDetail: string
  if (r.resolved === 0) {
    repay = FACTOR_MAX.repayment / 2
    repayDetail = 'No repayments due yet, so this starts at a neutral half.'
  } else {
    repay = (FACTOR_MAX.repayment * (r.onTime + 0.5 * r.late)) / r.resolved - 5 * r.missed
    repayDetail = `${r.onTime} on time, ${r.late} late, ${r.missed} currently missed (of ${r.resolved} due).`
  }
  repay = Math.max(0, Math.min(FACTOR_MAX.repayment, repay))

  const sm = savingMonthsInWindow(d)
  const saving = (FACTOR_MAX.saving * sm) / SAVING_WINDOW
  const ageMonths = Math.min(d.month, AGE_FULL_MONTHS)
  const age = (FACTOR_MAX.age * ageMonths) / AGE_FULL_MONTHS
  const identity = d.profile.idCheck === 'passed' ? FACTOR_MAX.identity : 0

  return [
    { key: 'repayment', label: 'On-time repayments', points: repay, max: FACTOR_MAX.repayment, detail: repayDetail },
    {
      key: 'saving',
      label: 'Saving consistency',
      points: saving,
      max: FACTOR_MAX.saving,
      detail: `You saved or invested in ${sm} of the last ${SAVING_WINDOW} months.`,
    },
    {
      key: 'age',
      label: 'Account age',
      points: age,
      max: FACTOR_MAX.age,
      detail: `${d.month} month${d.month === 1 ? '' : 's'} old. Full marks at ${AGE_FULL_MONTHS} months.`,
    },
    {
      key: 'identity',
      label: 'Identity check',
      points: identity,
      max: FACTOR_MAX.identity,
      detail: identity ? 'Simulated identity check passed.' : 'Complete the simulated identity check.',
    },
  ]
}

export function trustScore(d: UserData): number {
  const s = factors(d).reduce((a, f) => a + f.points, 0)
  return Math.max(0, Math.min(100, Math.round(s)))
}

export function scoreBand(s: number): { label: string; tone: 'low' | 'mid' | 'good' | 'great' } {
  if (s >= 80) return { label: 'Excellent', tone: 'great' }
  if (s >= 65) return { label: 'Strong', tone: 'good' }
  if (s >= 50) return { label: 'Building steadily', tone: 'mid' }
  if (s >= 35) return { label: 'Getting started', tone: 'mid' }
  return { label: 'New', tone: 'low' }
}

export function tips(d: UserData): string[] {
  const out: string[] = []
  const r = repaymentStats(d)
  const sm = savingMonthsInWindow(d)
  if (d.profile.idCheck !== 'passed') out.push('Complete the simulated identity check for +15 points.')
  if (r.missed > 0) out.push(`Pay your ${r.missed} missed instalment${r.missed > 1 ? 's' : ''}: each one costs 5 points until it is paid.`)
  if (!d.savingMonths.includes(d.month)) out.push('Deposit or invest any amount this month (even £1) to count it as a saving month.')
  if (sm < SAVING_WINDOW) out.push(`Save in ${SAVING_WINDOW - sm} more month${SAVING_WINDOW - sm > 1 ? 's' : ''} within a 6-month window to max out saving consistency.`)
  if (r.resolved === 0) out.push('Repay a small credit drawdown on time to build repayment history above the neutral starting point.')
  if (d.credit.status === 'approved' && d.credit.drawdowns.some((x) => x.status === 'active') && !d.settings.autopay)
    out.push('Turn on autopay in Settings so instalments are never missed.')
  if (d.month < AGE_FULL_MONTHS) out.push('Account age grows automatically: each month adds about 1.7 points, up to 12 months.')
  return out.slice(0, 5)
}
