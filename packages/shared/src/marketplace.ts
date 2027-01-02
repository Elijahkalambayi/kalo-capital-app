import type { Currency, MinorUnits } from './money'
import { formatMoney } from './money'

/** Marketplace categories. Add a new key here when a later category is ready. */
export const MARKETPLACE_CATEGORIES = ['investment', 'insurance'] as const
export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number]

export const MARKETPLACE_CATEGORY_LABEL: Record<MarketplaceCategory, string> = {
  investment: 'Investments',
  insurance: 'Insurance',
}

export const MARKETPLACE_BADGES = ['Sponsored', 'Partner'] as const
export type MarketplaceBadge = (typeof MARKETPLACE_BADGES)[number]

export const MARKETPLACE_LISTING_STATUSES = ['draft', 'published'] as const
export type MarketplaceListingStatus = (typeof MARKETPLACE_LISTING_STATUSES)[number]

export const INVESTMENT_DISCLAIMERS = ['Demo listing. Test money only.', 'Capital at risk.', "Not financial advice. Kalo doesn't recommend products."] as const

export const INSURANCE_DISCLAIMERS = ['Demo listing. Test money only.', 'Cover is provided by the partner, not by Kalo.'] as const

export const MARKETPLACE_DEMO_NOTICE = 'This is a demo marketplace. You pay with test money. Partners here are made up for the prototype.'

const BANNED_COPY =
  /\b(FCA|SEC|FINRA)\b|authori[sz]ed by|guaranteed returns?|risk[- ]free|\b(Aviva|Direct Line|Admiral|Vanguard|Hargreaves|Legal & General|Prudential|AXA|Zurich)\b/i

/** Fee taken from the amount the person pays. Integer pence only. */
export function marketplaceFee(amount: MinorUnits, feeBps: number, feeFlat: MinorUnits): MinorUnits {
  const variable = Math.floor((amount * feeBps + 5_000) / 10_000)
  return feeFlat + variable
}

export function marketplaceNet(amount: MinorUnits, feeBps: number, feeFlat: MinorUnits): MinorUnits {
  return amount - marketplaceFee(amount, feeBps, feeFlat)
}

export function marketplaceDisclaimers(category: MarketplaceCategory): readonly string[] {
  return category === 'insurance' ? INSURANCE_DISCLAIMERS : INVESTMENT_DISCLAIMERS
}

export function marketplaceCostLabel(minAmount: MinorUnits, feeBps: number, feeFlat: MinorUnits, currency: Currency = 'GBP'): string {
  const from = `From ${formatMoney(minAmount, currency)}`
  if (feeBps === 0 && feeFlat === 0) return `${from} · no fee`
  if (feeFlat > 0 && feeBps === 0) return `${from} · ${formatMoney(feeFlat, currency)} fee`
  if (feeFlat === 0) return `${from} · ${(feeBps / 100).toFixed(feeBps % 100 === 0 ? 0 : 1)}% fee`
  return `${from} · fee applies`
}

export function listingCopyProblem(text: string): string | null {
  if (BANNED_COPY.test(text)) return 'Use plain demo wording. Do not claim authorisation, promise returns, or use real brand names.'
  return null
}

export function logoInitials(name: string): string {
  const parts = name
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'P'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}
