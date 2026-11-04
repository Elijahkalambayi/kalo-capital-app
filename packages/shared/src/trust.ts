/**
 * Transparent, rules-based Trust Score (0–100).
 *
 * Every point is attributable to one of four factors so a person can see exactly
 * why their score moved. This is a demonstration model, not a credit-reference
 * score. The server is the only place it is computed for decisions; the app
 * only renders the breakdown the API returns.
 */

export type InstalmentStatus = 'upcoming' | 'paid' | 'paid_late' | 'missed'

export interface TrustInput {
  /** Current simulated month (0 = sign-up month). */
  month: number
  identityVerified: boolean
  /** Simulated months in which the person deposited or invested. */
  savingMonths: readonly number[]
  /** Status of every credit instalment the person has ever had. */
  instalmentStatuses: readonly InstalmentStatus[]
  autopay: boolean
  hasActiveDrawdown: boolean
}

export type FactorKey = 'repayment' | 'saving' | 'age' | 'identity'

export interface TrustFactor {
  key: FactorKey
  label: string
  /** Points awarded, rounded to one decimal place for display. */
  points: number
  max: number
  detail: string
}

export interface TrustBreakdown {
  score: number
  band: ScoreBand
  factors: TrustFactor[]
  tips: string[]
}

export const FACTOR_MAX: Readonly<Record<FactorKey, number>> = { repayment: 35, saving: 30, age: 20, identity: 15 }
export const SAVING_WINDOW_MONTHS = 6
export const ACCOUNT_AGE_FULL_MONTHS = 12
/** Points lost per instalment that is currently missed and unpaid. */
export const MISSED_PENALTY = 5

export interface RepaymentStats {
  onTime: number
  late: number
  missed: number
  resolved: number
}

export function repaymentStats(statuses: readonly InstalmentStatus[]): RepaymentStats {
  let onTime = 0
  let late = 0
  let missed = 0
  for (const s of statuses) {
    if (s === 'paid') onTime++
    else if (s === 'paid_late') late++
    else if (s === 'missed') missed++
  }
  return { onTime, late, missed, resolved: onTime + late + missed }
}

export function savingMonthsInWindow(month: number, savingMonths: readonly number[]): number {
  const from = month - (SAVING_WINDOW_MONTHS - 1)
  return new Set(savingMonths.filter((m) => m >= from && m <= month)).size
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const oneDp = (v: number) => Math.round(v * 10) / 10

function rawFactors(input: TrustInput): { key: FactorKey; label: string; raw: number; detail: string }[] {
  const r = repaymentStats(input.instalmentStatuses)
  let repayment: number
  let repaymentDetail: string
  if (r.resolved === 0) {
    // With no history we neither reward nor punish: start at a neutral half.
    repayment = FACTOR_MAX.repayment / 2
    repaymentDetail = 'No repayments due yet, so this starts at a neutral half.'
  } else {
    // Late payments earn half credit; each still-missed instalment costs a flat penalty.
    repayment = (FACTOR_MAX.repayment * (r.onTime + 0.5 * r.late)) / r.resolved - MISSED_PENALTY * r.missed
    repaymentDetail = `${r.onTime} on time, ${r.late} late, ${r.missed} currently missed (of ${r.resolved} due).`
  }
  const saved = savingMonthsInWindow(input.month, input.savingMonths)
  const ageMonths = Math.min(input.month, ACCOUNT_AGE_FULL_MONTHS)
  return [
    { key: 'repayment', label: 'On-time repayments', raw: clamp(repayment, 0, FACTOR_MAX.repayment), detail: repaymentDetail },
    {
      key: 'saving',
      label: 'Saving consistency',
      raw: (FACTOR_MAX.saving * saved) / SAVING_WINDOW_MONTHS,
      detail: `You saved or invested in ${saved} of the last ${SAVING_WINDOW_MONTHS} months.`,
    },
    {
      key: 'age',
      label: 'Account age',
      raw: (FACTOR_MAX.age * ageMonths) / ACCOUNT_AGE_FULL_MONTHS,
      detail: `${input.month} month${input.month === 1 ? '' : 's'} old. Full marks at ${ACCOUNT_AGE_FULL_MONTHS} months.`,
    },
    {
      key: 'identity',
      label: 'Identity check',
      raw: input.identityVerified ? FACTOR_MAX.identity : 0,
      detail: input.identityVerified ? 'Simulated identity check passed.' : 'Complete the simulated identity check.',
    },
  ]
}

export function trustScore(input: TrustInput): number {
  const total = rawFactors(input).reduce((a, f) => a + f.raw, 0)
  return clamp(Math.round(total), 0, 100)
}

export type ScoreTone = 'low' | 'mid' | 'good' | 'great'
export interface ScoreBand {
  label: string
  tone: ScoreTone
}

export function scoreBand(score: number): ScoreBand {
  if (score >= 80) return { label: 'Excellent', tone: 'great' }
  if (score >= 65) return { label: 'Strong', tone: 'good' }
  if (score >= 50) return { label: 'Building steadily', tone: 'mid' }
  if (score >= 35) return { label: 'Getting started', tone: 'mid' }
  return { label: 'New', tone: 'low' }
}

export function trustTips(input: TrustInput): string[] {
  const tips: string[] = []
  const r = repaymentStats(input.instalmentStatuses)
  const saved = savingMonthsInWindow(input.month, input.savingMonths)
  if (!input.identityVerified) tips.push(`Complete the simulated identity check for +${FACTOR_MAX.identity} points.`)
  if (r.missed > 0) tips.push(`Pay your ${r.missed} missed instalment${r.missed > 1 ? 's' : ''}: each one costs ${MISSED_PENALTY} points until it is paid.`)
  if (!input.savingMonths.includes(input.month)) tips.push('Deposit or invest any amount this month (even £1) to count it as a saving month.')
  if (saved < SAVING_WINDOW_MONTHS) {
    const more = SAVING_WINDOW_MONTHS - saved
    tips.push(`Save in ${more} more month${more > 1 ? 's' : ''} within a ${SAVING_WINDOW_MONTHS}-month window to max out saving consistency.`)
  }
  if (r.resolved === 0) tips.push('Repay a small credit drawdown on time to build repayment history above the neutral starting point.')
  if (input.hasActiveDrawdown && !input.autopay) tips.push('Turn on autopay in Settings so instalments are never missed.')
  if (input.month < ACCOUNT_AGE_FULL_MONTHS) tips.push('Account age grows automatically: each month adds about 1.7 points, up to 12 months.')
  return tips.slice(0, 5)
}

export function trustBreakdown(input: TrustInput): TrustBreakdown {
  const score = trustScore(input)
  return {
    score,
    band: scoreBand(score),
    factors: rawFactors(input).map((f) => ({ key: f.key, label: f.label, points: oneDp(f.raw), max: FACTOR_MAX[f.key], detail: f.detail })),
    tips: trustTips(input),
  }
}
