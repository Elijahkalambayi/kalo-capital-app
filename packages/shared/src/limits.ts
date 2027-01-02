import type { MinorUnits } from './money'

/** Product limits for the prototype. Server-enforced; the app shows them as hints. */
export const LIMITS = {
  welcomeGrant: 100_00, // £100 test money after onboarding
  minDeposit: 1_00,
  maxDeposit: 1_000_00, // per deposit
  maxWallet: 10_000_00, // wallet cap
  minWithdrawal: 1_00,
  minInvestment: 1_00, // invest from £1
  minDrawdown: 5_00,
  minEarnedDraw: 5_00,
  minMarketplace: 1_00,
  nameMin: 2,
  nameMax: 40,
  passwordMin: 10,
  passwordMax: 200,
} as const satisfies Record<string, MinorUnits | number>

export const CREDIT_TERMS = [3, 6] as const
export type CreditTerm = (typeof CREDIT_TERMS)[number]
