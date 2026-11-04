import type { CreditTier } from './credit'
import type { RiskAppetite, Goal, RiskBand } from './investing'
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
  risk: RiskAppetite | null
  identityStatus: IdentityStatus
  onboarded: boolean
  createdAt: number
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
}

export interface OpportunityDTO {
  id: string
  round: number
  title: string
  borrower: string
  category: string
  location: string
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
  emoji: string
  status: 'open' | 'funded'
  myInvested: MinorUnits
}

export interface InvestmentDTO {
  id: string
  opportunityId: string
  title: string
  borrower: string
  emoji: string
  band: RiskBand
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

export type ActivityKind =
  | 'welcome'
  | 'deposit'
  | 'withdraw'
  | 'withdraw_returned'
  | 'invest'
  | 'return'
  | 'late'
  | 'credit_approved'
  | 'credit_declined'
  | 'credit_draw'
  | 'credit_repay'
  | 'credit_missed'
  | 'month'
  | 'identity'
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
  portfolio: {
    investments: InvestmentDTO[]
    principalOutstanding: MinorUnits
    interestEarned: MinorUnits
    projectedInterest: MinorUnits
  }
  pendingPayments: PaymentDTO[]
  recentActivity: ActivityDTO[]
  provider: { mode: 'sandbox' | 'partner'; label: string }
  limits: {
    minDeposit: MinorUnits
    maxDeposit: MinorUnits
    maxWallet: MinorUnits
    minInvestment: MinorUnits
    minDrawdown: MinorUnits
    welcomeGrant: MinorUnits
  }
}

export interface MutationResponse<R = Record<string, unknown>> {
  result: R
  message: string
  state: StateDTO
}

export interface LedgerCheckDTO {
  ok: boolean
  checkedAt: number
  entries: number
  postings: number
  accounts: { id: string; kind: string; currency: Currency; cachedBalance: MinorUnits; postedBalance: MinorUnits; ok: boolean }[]
  unbalancedEntries: string[]
}
