import type { CreditTier } from './credit'
import type { RiskAppetite, Goal, RiskBand } from './investing'
import type { CapPercent, EarnedFeeTier, EarningsWindow, ShiftStatus, WorkConnector } from './earned'
import type { PayCycle, ShiftSyncMethod } from './employer'
import type { UserRole } from './roles'
import type { PotMix, PotStats } from './pot'
import type { MarketplaceBadge, MarketplaceCategory, MarketplaceListingStatus } from './marketplace'
import type { BasisPoints, Currency, MinorUnits } from './money'
import type { InstalmentStatus, TrustBreakdown } from './trust'

/** Response shapes of the Kalo API (v1). The app renders these and computes nothing financial. */

export type ErrorCode =
  | 'validation_failed'
  | 'unauthorized'
  | 'session_expired'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'email_taken'
  | 'invalid_credentials'
  | 'insufficient_funds'
  | 'limit_exceeded'
  | 'invalid_state'
  | 'opportunity_unavailable'
  | 'payment_in_progress'
  | 'idempotency_key_required'
  | 'idempotency_key_reused'
  | 'rate_limited'
  | 'provider_unavailable'
  | 'payload_too_large'
  | 'internal_error'

export interface ApiErrorBody {
  error: {
    code: ErrorCode
    message: string
    requestId: string
    /** Field-level validation messages, keyed by field path. */
    fields?: Record<string, string>
    retryable?: boolean
  }
}

export interface SessionTokens {
  accessToken: string
  accessTokenExpiresAt: number
  refreshToken: string
  refreshTokenExpiresAt: number
}

export interface AuthResponse {
  tokens: SessionTokens
  user: { id: string; email: string }
}

export type IdentityStatus = 'none' | 'passed' | 'review' | 'rejected'

export interface UserDTO {
  id: string
  email: string
  name: string
  goal: Goal | null
  roles: UserRole[]
  risk: RiskAppetite | null
  identityStatus: IdentityStatus
  onboarded: boolean
  createdAt: number
  termsVersion: string | null
  termsAcceptedAt: number | null
}

export interface InstalmentDTO {
  n: number
  dueMonth: number
  dueLabel: string
  amount: MinorUnits
  paid: MinorUnits
  status: InstalmentStatus
  paidMonth: number | null
}

export interface DrawdownDTO {
  id: string
  principal: MinorUnits
  aprBps: BasisPoints
  term: number
  startMonth: number
  totalRepayable: MinorUnits
  status: 'active' | 'repaid'
  instalments: InstalmentDTO[]
  outstanding: MinorUnits
  next: InstalmentDTO | null
  settlement: { payNow: MinorUnits; rebate: MinorUnits }
}

export interface CreditDTO {
  status: 'none' | 'approved' | 'declined'
  limit: MinorUnits
  aprBps: BasisPoints
  decidedScore: number | null
  decidedMonth: number | null
  reasons: string[]
  activeDrawdown: DrawdownDTO | null
  pastDrawdowns: DrawdownDTO[]
  tiers: readonly CreditTier[]
  minScore: number
  /** Amount the borrower can draw from their approved personal credit limit. */
  availableToDraw: MinorUnits
}

/** Lender-facing loan. Never includes borrower name, location or other PII. */
export interface OpportunityDTO {
  id: string
  round: number
  publicRef: string
  title: string
  poolLabel: string
  category: string
  summary: string
  purpose: string
  currency: Currency
  target: MinorUnits
  raised: MinorUnits
  remaining: MinorUnits
  rateBps: BasisPoints
  term: number
  band: RiskBand
  bandLabel: string
  bandDescription: string
  kycVerified: boolean
  affordabilityVerified: boolean
  status: 'open' | 'funded'
  myInvested: MinorUnits
}

/** Lender-facing holding. Title is an anonymised loan reference, never a person. */
export interface InvestmentDTO {
  id: string
  opportunityId: string
  publicRef: string
  title: string
  poolLabel: string
  category: string
  band: RiskBand
  kycVerified: boolean
  affordabilityVerified: boolean
  principal: MinorUnits
  rateBps: BasisPoints
  term: number
  startMonth: number
  monthsPaid: number
  principalReturned: MinorUnits
  interestEarned: MinorUnits
  projectedInterest: MinorUnits
  lateMonths: number
  status: 'active' | 'completed'
}

export interface PotAllocationDTO {
  opportunityId: string
  publicRef: string
  title: string
  category: string
  band: RiskBand
  amount: MinorUnits
  rateBps: BasisPoints
  term: number
}

export interface PotSpreadDTO {
  drawCount: number
  averageAmount: MinorUnits
  label: string
}

export interface ShiftDTO {
  id: string
  label: string
  dayIndex: number
  dateLabel: string
  startTime: string
  endTime: string
  hoursHundredths: number
  hourlyRate: MinorUnits
  earnedAmount: MinorUnits
  tipsAmount: MinorUnits
  bonusAmount: MinorUnits
  punchedIn: boolean
  punchedOut: boolean
  status: ShiftStatus
  unlocked: boolean
}

export interface EarnedDrawDTO {
  id: string
  amount: MinorUnits
  fee: MinorUnits
  dayIndex: number
  settled: boolean
  createdAt: number
}

export interface WindowOverviewDTO {
  window: EarningsWindow
  completedShifts: number
  hoursHundredths: number
  verifiedEarnings: MinorUnits
  excludedTips: MinorUnits
  excludedBonuses: MinorUnits
  optionalCapPercent: CapPercent
  mandatoryCapPercent: CapPercent
  capPercent: CapPercent
  capAmount: MinorUnits
  drawn: MinorUnits
  fees: MinorUnits
  available: MinorUnits
  recommendFifty: boolean
}

export interface EarnedPayDTO {
  linked: boolean
  connector: WorkConnector | null
  connectorLabel: string | null
  hoursHundredths: number
  hourlyRate: MinorUnits
  earned: MinorUnits
  availableNow: MinorUnits
  drawn: MinorUnits
  feesOwed: MinorUnits
  expectedPay: MinorUnits
  paydayDeduction: MinorUnits
  paydayRemaining: MinorUnits
  capPercent: CapPercent
  optionalCapPercent: CapPercent
  mandatoryCapPercent: CapPercent
  window: EarningsWindow
  simDay: number
  completedShifts: number
  verifiedEarnings: MinorUnits
  excludedTips: MinorUnits
  excludedBonuses: MinorUnits
  drawnInWindow: MinorUnits
  capAmount: MinorUnits
  annualizedPay: MinorUnits
  livingWageAnnual: MinorUnits
  belowLivingWage: boolean
  recommendFifty: boolean
  unlockHint: string | null
  punchHint: string
  previewEmpty: boolean
  shifts: ShiftDTO[]
  draws: EarnedDrawDTO[]
  windows: WindowOverviewDTO[]
  feeTier: EarnedFeeTier
  feeBps: number
  feeCap: MinorUnits
  feeLabel: string
  feeRule: string
  feeNudge: string | null
  settledDrawCount: number
  connectedJob: ConnectedJobDTO | null
}

export interface ConnectedJobDTO {
  employerId: string
  employerName: string
  payCycle: PayCycle
  payCycleLabel: string
  hourlyRate: MinorUnits
  shiftSyncMethod: ShiftSyncMethod
  shiftSyncLabel: string
  paydayNote: string
  verified: boolean
}

export interface EmployerSummaryDTO {
  id: string
  name: string
  inviteCode: string
  workEmailDomain: string
  payCycle: PayCycle
  payCycleLabel: string
  hourlyRate: MinorUnits
  status: 'pilot'
  statusBadge: string
}

export interface EmployerStaffDTO {
  userId: string
  name: string
  email: string
  workEmail: string | null
  verified: boolean
  hourlyRate: MinorUnits
  hoursHundredths: number
  drawn: MinorUnits
  feesOwed: MinorUnits
}

export interface PaydayDeductionDTO {
  employeeName: string
  email: string
  drawsCount: number
  grossDrawn: MinorUnits
  feeTotal: MinorUnits
  totalPayrollDeduction: MinorUnits
  payDate: string
}

export interface EmployerPilotOverviewDTO {
  employer: EmployerSummaryDTO
  staff: EmployerStaffDTO[]
  payday: {
    payDate: string
    rows: PaydayDeductionDTO[]
    csv: string
    filename: string
  }
  sampleCsvDate: string
  notice: string
}

export interface PotDTO extends PotStats {
  targetRateMinBps: BasisPoints
  targetRateMaxBps: BasisPoints
  myContribution: MinorUnits
  myRisk: RiskAppetite | null
  myMix: PotMix
  returnFundedBy: 'capped_draw_fees'
  lenderFeeSharePercent: number
  kaloFeeSharePercent: number
  returnWindow: string
}

export type ActivityKind =
  | 'welcome'
  | 'deposit'
  | 'withdraw'
  | 'withdraw_returned'
  | 'invest'
  | 'pot_topup'
  | 'return'
  | 'late'
  | 'credit_approved'
  | 'credit_declined'
  | 'credit_draw'
  | 'credit_repay'
  | 'credit_missed'
  | 'work_linked'
  | 'earned_draw'
  | 'payday'
  | 'month'
  | 'identity'
  | 'marketplace_payin'
  | 'family'
  | 'reset'

export interface ActivityDTO {
  id: string
  kind: ActivityKind
  title: string
  detail: string | null
  amount: MinorUnits | null
  currency: Currency
  month: number
  monthLabel: string
  createdAt: number
}

export type PaymentStatus = 'pending' | 'processing' | 'settled' | 'failed' | 'reversed'

export interface PaymentDTO {
  id: string
  direction: 'inbound' | 'outbound'
  amount: MinorUnits
  currency: Currency
  status: PaymentStatus
  failureReason: string | null
  createdAt: number
}

export interface MarketplaceProductDTO {
  id: string
  partnerId: string
  partnerName: string
  logoInitials: string
  category: MarketplaceCategory
  categoryLabel: string
  name: string
  description: string
  minAmount: MinorUnits
  feeBps: number
  feeFlat: MinorUnits
  costLabel: string
  keyTerms: string[]
  badge: MarketplaceBadge
  demo: true
  disclaimers: string[]
  illustrativeNote: string | null
  status: MarketplaceListingStatus
}

export interface MarketplaceHoldingDTO {
  id: string
  productId: string
  productName: string
  partnerName: string
  category: MarketplaceCategory
  categoryLabel: string
  amountPaid: MinorUnits
  feesPaid: MinorUnits
  payments: number
  lastPaidAt: number
}

export interface MarketplacePartnerDTO {
  id: string
  name: string
  logoInitials: string
  demoCodeHint: string
}

export interface StateDTO {
  user: UserDTO
  settings: { autopay: boolean; hideBalances: boolean }
  sim: { month: number; epoch: number; label: string }
  currency: Currency
  balances: {
    wallet: MinorUnits
    invested: MinorUnits
    creditOutstanding: MinorUnits
    pendingWithdrawals: MinorUnits
  }
  trust: TrustBreakdown & { history: { month: number; label: string; score: number }[] }
  credit: CreditDTO
  pot: PotDTO
  earnedPay: EarnedPayDTO
  portfolio: {
    investments: InvestmentDTO[]
    principalOutstanding: MinorUnits
    interestEarned: MinorUnits
    projectedInterest: MinorUnits
  }
  pendingPayments: PaymentDTO[]
  marketplace: {
    holdings: MarketplaceHoldingDTO[]
    paidIn: MinorUnits
  }
  recentActivity: ActivityDTO[]
  provider: { mode: 'sandbox' | 'partner'; label: string }
  limits: {
    minDeposit: MinorUnits
    maxDeposit: MinorUnits
    maxWallet: MinorUnits
    minInvestment: MinorUnits
    minDrawdown: MinorUnits
    minEarnedDraw: MinorUnits
    minMarketplace: MinorUnits
    welcomeGrant: MinorUnits
  }
}

export interface MutationResponse<R = Record<string, unknown>> {
  result: R
  message: string
  state: StateDTO
}

export interface LearnCoachDTO {
  answer: string
  topic: string
  source: 'model' | 'guide'
  disclaimer: string
}

export interface LedgerCheckDTO {
  ok: boolean
  checkedAt: number
  entries: number
  postings: number
  accounts: { id: string; kind: string; currency: Currency; cachedBalance: MinorUnits; postedBalance: MinorUnits; ok: boolean }[]
  unbalancedEntries: string[]
}
