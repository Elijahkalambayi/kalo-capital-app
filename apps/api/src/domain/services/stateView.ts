import type { ActivityDTO, ActivityKind, CreditDTO, DrawdownDTO, InstalmentDTO, InvestmentDTO, PaymentDTO, StateDTO } from '@kalo/shared'
import { toEarnedPayDTO } from './earned'
import { toHoldingsDTO } from './marketplace'
import {
  CREDIT_MIN_SCORE,
  CREDIT_TIERS,
  LIMITS,
  loanDisplayTitle,
  nextInstalment,
  parseRoles,
  projectedInterest,
  settlementQuote,
  simulatedMonthLabel,
  trustBreakdown,
  verifiedPoolLabel,
} from '@kalo/shared'
import type { ProviderBundle } from '../ports'
import type { DrawdownRow, InstalmentRow, PaymentRow, UserSnapshot } from './snapshot'
import { instalmentsOf, pendingWithdrawals, trustInputOf } from './snapshot'
import type { PotRowStats } from './pot'
import { toPotDTO } from './pot'

/** Pure projection from stored rows to the API's state document. Lender views never include borrower PII. */
export function toStateDTO(s: UserSnapshot, provider: Pick<ProviderBundle, 'name' | 'label'>, pot: PotRowStats): StateDTO {
  const u = s.user
  const label = (m: number) => simulatedMonthLabel(u.sim_epoch, m, false)
  const breakdown = trustBreakdown(trustInputOf(s))
  const drawdowns = s.drawdowns.map((d) => toDrawdownDTO(d, instalmentsOf(s, d.id), u.sim_month, u.sim_epoch))
  const active = drawdowns.find((d) => d.status === 'active') ?? null
  const approvedLimit = s.creditLine?.status === 'approved' ? s.creditLine.limit_amount : 0
  const availableToDraw = s.creditLine?.status === 'approved' && !active ? Math.max(0, approvedLimit) : 0

  const credit: CreditDTO = {
    status: s.creditLine?.status ?? 'none',
    limit: s.creditLine?.limit_amount ?? 0,
    aprBps: s.creditLine?.apr_bps ?? 0,
    decidedScore: s.creditLine?.decided_score ?? null,
    decidedMonth: s.creditLine?.decided_month ?? null,
    reasons: s.creditLine ? (JSON.parse(s.creditLine.reasons) as string[]) : [],
    activeDrawdown: active,
    pastDrawdowns: drawdowns.filter((d) => d.status !== 'active').reverse(),
    tiers: CREDIT_TIERS,
    minScore: CREDIT_MIN_SCORE,
    availableToDraw,
  }

  const investments: InvestmentDTO[] = s.investments.map((i) => ({
    id: i.id,
    opportunityId: i.opportunity_id,
    publicRef: i.public_ref,
    title: loanDisplayTitle(i.public_ref, i.round, i.category),
    poolLabel: verifiedPoolLabel(i.band),
    category: i.category,
    band: i.band,
    kycVerified: i.kyc_verified === 1,
    affordabilityVerified: i.affordability_verified === 1,
    principal: i.principal,
    rateBps: i.rate_bps,
    term: i.term,
    startMonth: i.start_month,
    monthsPaid: i.months_paid,
    principalReturned: i.principal_returned,
    interestEarned: i.interest_earned,
    projectedInterest: projectedInterest(i.principal, i.rate_bps, i.term),
    lateMonths: i.late_months,
    status: i.status,
  }))

  const history = s.scoreHistory.map((h) => ({ month: h.month, label: simulatedMonthLabel(u.sim_epoch, h.month, true), score: h.score }))
  if (!history.some((h) => h.month === u.sim_month))
    history.push({ month: u.sim_month, label: simulatedMonthLabel(u.sim_epoch, u.sim_month, true), score: breakdown.score })

  return {
    user: {
      id: u.id,
      email: u.email,
      name: u.name,
      goal: u.goal,
      roles: u.onboarded === 1 || (u.roles && u.roles !== '[]') ? parseRoles(u.roles, u.goal) : [],
      risk: u.risk,
      identityStatus: u.identity_status,
      onboarded: u.onboarded === 1,
      createdAt: u.created_at,
      termsVersion: u.terms_version ?? null,
      termsAcceptedAt: u.terms_accepted_at ?? null,
    },
    settings: { autopay: u.autopay === 1, hideBalances: u.hide_balances === 1 },
    sim: { month: u.sim_month, epoch: u.sim_epoch, label: label(u.sim_month) },
    currency: u.currency,
    balances: {
      wallet: s.balances.wallet,
      invested: s.balances.invested,
      creditOutstanding: Math.max(0, -s.balances.credit - (s.workLink?.drawn ?? 0) - (s.workLink?.family_shared ?? 0)),
      pendingWithdrawals: pendingWithdrawals(s),
    },
    trust: { ...breakdown, history },
    credit,
    pot: toPotDTO(pot, s),
    earnedPay: toEarnedPayDTO(s.workLink, s.shifts, s.earnedDraws, s.user.sim_month, s.balances.invested, s.employer),
    portfolio: {
      investments,
      principalOutstanding: investments.reduce((a, i) => a + (i.principal - i.principalReturned), 0),
      interestEarned: investments.reduce((a, i) => a + i.interestEarned, 0),
      projectedInterest: investments.filter((i) => i.status === 'active').reduce((a, i) => a + i.projectedInterest - i.interestEarned, 0),
    },
    pendingPayments: s.openPayments.map(toPaymentDTO),
    marketplace: {
      holdings: toHoldingsDTO(s.marketplaceHoldings),
      paidIn: s.marketplaceHoldings.reduce((a, h) => a + h.amount, 0),
    },
    recentActivity: s.activity.map((a): ActivityDTO => ({
      id: a.id,
      kind: a.kind as ActivityKind,
      title: a.title,
      detail: a.detail,
      amount: a.amount,
      currency: a.currency,
      month: a.sim_month,
      monthLabel: label(a.sim_month),
      createdAt: a.created_at,
    })),
    provider: { mode: provider.name, label: provider.label },
    limits: {
      minDeposit: LIMITS.minDeposit,
      maxDeposit: LIMITS.maxDeposit,
      maxWallet: LIMITS.maxWallet,
      minInvestment: LIMITS.minInvestment,
      minDrawdown: LIMITS.minDrawdown,
      minEarnedDraw: LIMITS.minEarnedDraw,
      minMarketplace: LIMITS.minMarketplace,
      welcomeGrant: LIMITS.welcomeGrant,
    },
  }
}

export function toInstalmentDTO(i: InstalmentRow, epoch: number): InstalmentDTO {
  return {
    n: i.n,
    dueMonth: i.due_month,
    dueLabel: simulatedMonthLabel(epoch, i.due_month, false),
    amount: i.amount,
    paid: i.paid,
    status: i.status,
    paidMonth: i.paid_month,
  }
}

export function toDrawdownDTO(d: DrawdownRow, inst: InstalmentRow[], month: number, epoch: number): DrawdownDTO {
  const state = inst.map((i) => ({ n: i.n, dueMonth: i.due_month, amount: i.amount, paid: i.paid, status: i.status }))
  const quote = settlementQuote({ principal: d.principal, totalRepayable: d.total_repayable, term: d.term }, state, month)
  const next = nextInstalment(inst.map((i) => ({ ...i, dueMonth: i.due_month })))
  return {
    id: d.id,
    principal: d.principal,
    aprBps: d.apr_bps,
    term: d.term,
    startMonth: d.start_month,
    totalRepayable: d.total_repayable,
    status: d.status,
    instalments: inst.map((i) => toInstalmentDTO(i, epoch)),
    outstanding: quote.outstanding,
    next: next ? toInstalmentDTO(next, epoch) : null,
    settlement: { payNow: quote.payNow, rebate: quote.rebate },
  }
}

export function toPaymentDTO(p: PaymentRow): PaymentDTO {
  return {
    id: p.id,
    direction: p.direction,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    failureReason: p.failure_reason,
    createdAt: p.created_at,
  }
}
