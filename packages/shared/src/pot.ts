import type { RiskAppetite, RiskBand } from './investing'
import { matchesRisk } from './investing'
import type { BasisPoints, MinorUnits } from './money'
import { formatMoney } from './money'
import { LIMITS } from './limits'

/** Lender mix for the single shared pot. */
export const POT_MIXES = ['earned_core', 'balanced'] as const
export type PotMix = (typeof POT_MIXES)[number]

export const POT_MIX_LABEL: Record<PotMix, string> = {
  earned_core: 'Earned-Wage Core',
  balanced: 'Balanced',
}

/** Internal book each mix is recorded against. Never listed as a browsable loan. */
export const POT_MIX_OPPORTUNITY: Record<PotMix, string> = {
  earned_core: 'kalo-pot-core',
  balanced: 'kalo-pot-balanced',
}

export const POT_MIX_CATEGORY: Record<PotMix, string> = {
  earned_core: 'Kalo Pot · Earned-Wage Core',
  balanced: 'Kalo Pot · Balanced',
}

/** Typical size of one anonymised worker wage draw used for the diversification line. */
export const WORKER_DRAW_SLICE: MinorUnits = 5_00

/** Demo marketplace liquidity seeded into the Kalo Pot so draws can settle instantly. */
export const POT_SEED_LIQUIDITY: MinorUnits = 25_000_00

/** Share of collected draw fees that is an illustrative lender target, paid over 1 to 2 months. */
export const LENDER_FEE_SHARE_PERCENT = 70
/** Share of collected draw fees kept by Kalo to run the platform. */
export const KALO_FEE_SHARE_PERCENT = 30
export const LENDER_RETURN_WINDOW = '1 to 2 months'

export function illustrativeLenderShare(fees: MinorUnits): MinorUnits {
  return Math.floor((fees * LENDER_FEE_SHARE_PERCENT) / 100)
}

/** Target (never guaranteed) annual return ranges, funded by capped draw fees. */
export const POT_MIX_RATES: Readonly<Record<PotMix, { minBps: BasisPoints; maxBps: BasisPoints; bookBps: BasisPoints }>> = {
  earned_core: { minBps: 450, maxBps: 600, bookBps: 520 },
  balanced: { minBps: 600, maxBps: 800, bookBps: 700 },
}

/** @deprecated Use POT_MIX_RATES. Kept so older risk labels still resolve a range. */
export const POT_TARGET_RATES: Readonly<Record<RiskAppetite, { minBps: BasisPoints; maxBps: BasisPoints }>> = {
  cautious: { minBps: 450, maxBps: 600 },
  balanced: { minBps: 600, maxBps: 800 },
  adventurous: { minBps: 600, maxBps: 800 },
}

export function mixFromRisk(risk: RiskAppetite | null | undefined): PotMix {
  return risk === 'cautious' ? 'earned_core' : 'balanced'
}

export interface WorkerDrawSpread {
  drawCount: number
  averageAmount: MinorUnits
  label: string
}

/** Describe a put-in as many small anonymised worker draws. No worker is named. */
export function spreadWorkerDraws(amount: MinorUnits, currency: 'GBP' | 'USD' = 'GBP'): WorkerDrawSpread {
  if (amount <= 0) return { drawCount: 0, averageAmount: 0, label: 'Spread across 0 verified worker draws' }
  const drawCount = Math.max(1, Math.round(amount / WORKER_DRAW_SLICE))
  const averageAmount = Math.round(amount / drawCount)
  const noun = drawCount === 1 ? 'draw' : 'draws'
  return {
    drawCount,
    averageAmount,
    label: `Spread across ${drawCount} verified worker ${noun} · avg ${formatMoney(averageAmount, currency)} each`,
  }
}

export interface MatchableLoan {
  id: string
  remaining: MinorUnits
  band: RiskBand
  status: 'open' | 'funded'
}

export interface AutoMatchSlice {
  opportunityId: string
  amount: MinorUnits
}

export type AutoMatchResult = { ok: true; slices: AutoMatchSlice[] } | { ok: false; reason: string }

/**
 * Split a lender top-up across anonymous verified loans for diversification.
 *
 * Rules:
 *  - only open loans that match the risk preference and still have room
 *  - each slice is at least `minSlice` (the £1 minimum)
 *  - prefer several loans when the amount allows, capped at 6
 *  - leftover pennies go to loans that still have capacity
 */
export function allocateAutoMatch(amount: MinorUnits, minSlice: MinorUnits, loans: readonly MatchableLoan[], risk: RiskAppetite): AutoMatchResult {
  if (amount < minSlice) return { ok: false, reason: `The minimum top-up is ${minSlice} minor units.` }
  const eligible = loans
    .filter((l) => l.status === 'open' && l.remaining >= minSlice && matchesRisk(l.band, risk))
    .slice()
    .sort((a, b) => b.remaining - a.remaining || a.id.localeCompare(b.id))
  if (eligible.length === 0) return { ok: false, reason: 'No verified loans currently match that risk preference.' }

  const capacity = eligible.reduce((a, l) => a + l.remaining, 0)
  if (amount > capacity) return { ok: false, reason: 'The pot does not have enough matching loan capacity for that amount right now.' }

  const maxSlices = Math.min(eligible.length, Math.floor(amount / minSlice), 6)
  const chosen = eligible.slice(0, Math.max(1, maxSlices))
  const slices: AutoMatchSlice[] = chosen.map((l) => ({ opportunityId: l.id, amount: 0 }))

  // Equal split, then hand out the remainder one minor unit at a time.
  const base = Math.floor(amount / slices.length)
  let leftover = amount - base * slices.length
  for (let i = 0; i < slices.length; i++) {
    const room = chosen[i]!.remaining
    const want = base + (leftover > 0 ? 1 : 0)
    if (leftover > 0) leftover--
    slices[i]!.amount = Math.min(want, room)
  }

  // If a loan was capped, push the unused amount onto others with room, then onto unused eligible loans.
  let placed = slices.reduce((a, s) => a + s.amount, 0)
  const byId = new Map(chosen.map((l) => [l.id, l]))
  const unused = eligible.slice(chosen.length)
  const pool = [...slices.map((s) => s.opportunityId), ...unused.map((l) => l.id)]
  for (const id of pool) {
    if (placed >= amount) break
    const loan = byId.get(id) ?? unused.find((l) => l.id === id)
    if (!loan) continue
    let slice = slices.find((s) => s.opportunityId === id)
    if (!slice) {
      slice = { opportunityId: id, amount: 0 }
      slices.push(slice)
      byId.set(id, loan)
    }
    const room = loan.remaining - slice.amount
    if (room <= 0) continue
    const add = Math.min(room, amount - placed)
    slice.amount += add
    placed += add
  }

  const filled = slices.filter((s) => s.amount >= minSlice)
  const total = filled.reduce((a, s) => a + s.amount, 0)
  if (total !== amount) return { ok: false, reason: 'Could not split that amount across matching verified loans.' }
  return { ok: true, slices: filled }
}

export interface PotSnapshotInput {
  availableCash: MinorUnits
  utilised: MinorUnits
  lenderPrincipal: MinorUnits
  seedLiquidity: MinorUnits
}

export interface PotStats {
  availableLiquidity: MinorUnits
  totalLiquidity: MinorUnits
  utilised: MinorUnits
  utilisationBps: number
  instantMatch: boolean
  status: 'live' | 'limited'
}

/** Derive the live pot figures lenders see. Utilisation is outstanding draws over total pot size. */
export function potStats(input: PotSnapshotInput): PotStats {
  const totalLiquidity = Math.max(0, input.availableCash + input.utilised)
  const utilisationBps = totalLiquidity === 0 ? 0 : Math.min(10_000, Math.round((input.utilised * 10_000) / totalLiquidity))
  return {
    availableLiquidity: Math.max(0, input.availableCash),
    totalLiquidity,
    utilised: Math.max(0, input.utilised),
    utilisationBps,
    instantMatch: input.availableCash >= LIMITS.minDrawdown,
    status: input.availableCash >= LIMITS.minDrawdown ? 'live' : 'limited',
  }
}

/** Principal share of credit instalment `n` (1-based). The last instalment absorbs rounding. */
export function creditInstalmentPrincipal(principal: MinorUnits, term: number, n: number): MinorUnits {
  const each = Math.floor(principal / term)
  return n === term ? principal - each * (term - 1) : each
}
