import type { RiskBand } from './investing'

/**
 * Lender-facing anonymity helpers.
 *
 * Borrowers are identified to lenders only by a stable public reference such as
 * `A-4821`. Names, emails, locations and other PII never leave this boundary.
 */

export const EWA_POOL_TITLE = 'Payroll-Backed Earned Wages · Verified Hours'
export const EWA_CATEGORY = 'Payroll-Backed Earned Wages'

/** Display title for an anonymised loan, e.g. "Loan #A-4821" or "Loan #A-4821 · R2". */
export function loanDisplayTitle(publicRef: string, round = 1, category?: string): string {
  if (category === EWA_CATEGORY) return EWA_POOL_TITLE
  if (category?.startsWith('Kalo Pot')) return category
  return round > 1 ? `Loan #${publicRef} · R${round}` : `Loan #${publicRef}`
}

/** Pool label shown when a holding is a diversified slice rather than a named person. */
export function verifiedPoolLabel(band: RiskBand): string {
  return `Verified Tier ${band} Pool`
}

/**
 * Deterministic public reference from a template id and risk band.
 * Same loan always maps to the same `A-4821`-style code.
 */
export function publicRefFor(templateId: string, band: RiskBand): string {
  let h = 2166136261
  for (let i = 0; i < templateId.length; i++) h = Math.imul(h ^ templateId.charCodeAt(i), 16777619)
  const n = 1000 + ((h >>> 0) % 9000)
  return `${band}-${n}`
}

/** Fields that must never appear on lender-facing payloads. */
export const LENDER_PII_KEYS = ['borrower', 'email', 'legalName', 'legal_name', 'phone', 'address', 'location'] as const

/**
 * High-level consumer loan categories shown to lenders. These describe the
 * purpose only — never the person.
 */
export const LOAN_CATEGORIES = ['Home Improvement', 'Education', 'Consolidation', 'Vehicle', 'Medical', 'Working Capital'] as const
export type LoanCategory = (typeof LOAN_CATEGORIES)[number]
