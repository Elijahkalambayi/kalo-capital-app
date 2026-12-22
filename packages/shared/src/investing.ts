import type { BasisPoints, MinorUnits } from './money'
import { simpleInterest } from './money'

export type RiskBand = 'A' | 'B' | 'C'
export type RiskAppetite = 'cautious' | 'balanced' | 'adventurous'
export type Goal = 'invest' | 'credit' | 'save' | 'learn'

export const BAND_INFO: Readonly<Record<RiskBand, { label: string; lateChanceBps: number; description: string }>> = {
  A: { label: 'Tier A · Lower risk', lateChanceBps: 0, description: 'Verified affordability and steadier repayment signals. Lower target return.' },
  B: { label: 'Tier B · Medium risk', lateChanceBps: 800, description: 'Verified borrower. Some chance of a late month.' },
  C: {
    label: 'Tier C · Higher risk',
    lateChanceBps: 1800,
    description: 'Verified borrower with more variable repayment signals. Higher chance of late months.',
  },
}

export function matchesRisk(band: RiskBand, risk: RiskAppetite | null): boolean {
  if (!risk || risk === 'adventurous') return true
  if (risk === 'cautious') return band === 'A'
  return band !== 'C'
}

/** Total simple interest expected over the full term. */
export function projectedInterest(principal: MinorUnits, rateBps: BasisPoints, term: number): MinorUnits {
  return simpleInterest(principal, rateBps, term)
}

/**
 * One month's scheduled repayment for an investment: equal principal and
 * interest slices, with the final month absorbing all rounding remainders.
 */
export function monthlyRepayment(inv: {
  principal: MinorUnits
  rateBps: BasisPoints
  term: number
  monthsPaid: number
  principalReturned: MinorUnits
  interestEarned: MinorUnits
}): { principal: MinorUnits; interest: MinorUnits } {
  const totalInterest = projectedInterest(inv.principal, inv.rateBps, inv.term)
  const isFinal = inv.monthsPaid === inv.term - 1
  return {
    principal: isFinal ? inv.principal - inv.principalReturned : Math.floor(inv.principal / inv.term),
    interest: isFinal ? totalInterest - inv.interestEarned : Math.floor(totalInterest / inv.term),
  }
}

/**
 * Deterministic pseudo-random draw in [0, 10000) basis points (FNV-1a), so a
 * given investment-month always plays out the same way, including on replay.
 */
export function deterministicBps(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return (h >>> 0) % 10000
}

export function isLateThisMonth(investmentId: string, month: number, band: RiskBand): boolean {
  return deterministicBps(`${investmentId}:${month}`) < BAND_INFO[band].lateChanceBps
}
