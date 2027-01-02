import type { Currency, InstalmentStatus, TrustInput } from '@kalo/shared'
import { userAccount } from '../ledger/ledger'
import type { MarketplaceHoldingRow } from './marketplace'

/** Raw rows as stored in D1 (integers for booleans and money). */
export interface UserRow {
  id: string
  email: string
  password_hash: string
  status: 'active' | 'deleted'
  name: string
  goal: 'invest' | 'credit' | 'save' | 'learn' | null
  roles: string
  risk: 'cautious' | 'balanced' | 'adventurous' | null
  identity_status: 'none' | 'passed' | 'review' | 'rejected'
  onboarded: number
  welcome_granted: number
  sim_month: number
  sim_epoch: number
  autopay: number
  hide_balances: number
  currency: Currency
  version: number
  created_at: number
  terms_version: string | null
  terms_accepted_at: number | null
}

export interface CreditLineRow {
  user_id: string
  status: 'approved' | 'declined'
  currency: Currency
  limit_amount: number
  apr_bps: number
  decided_month: number
  decided_score: number
  reasons: string
  provider_ref: string | null
}

export interface DrawdownRow {
  id: string
  currency: Currency
  principal: number
  apr_bps: number
  term: number
  start_month: number
  total_repayable: number
  status: 'active' | 'repaid'
  provider_ref: string | null
  created_at: number
}

export interface InstalmentRow {
  drawdown_id: string
  n: number
  due_month: number
  amount: number
  paid: number
  status: InstalmentStatus
  paid_month: number | null
}

export interface InvestmentRow {
  id: string
  opportunity_id: string
  currency: Currency
  principal: number
  rate_bps: number
  term: number
  band: 'A' | 'B' | 'C'
  start_month: number
  months_paid: number
  principal_returned: number
  interest_earned: number
  late_months: number
  status: 'active' | 'completed'
  title: string
  public_ref: string
  category: string
  round: number
  kyc_verified: number
  affordability_verified: number
}

export interface PaymentRow {
  id: string
  user_id: string
  direction: 'inbound' | 'outbound'
  amount: number
  currency: Currency
  status: 'pending' | 'processing' | 'settled' | 'failed' | 'reversed'
  provider: string
  external_ref: string | null
  idempotency_key: string
  failure_reason: string | null
  created_at: number
  updated_at: number
}

export interface ActivityRow {
  id: string
  sim_month: number
  kind: string
  title: string
  detail: string | null
  amount: number | null
  currency: Currency
  created_at: number
}

export interface WorkLinkRow {
  user_id: string
  connector: 'adp' | 'workday' | 'gusto' | 'sage' | 'open_banking'
  hours_hundredths: number
  hourly_rate: number
  earned: number
  drawn: number
  fees_owed: number
  expected_pay: number
  linked_at: number
  cap_bps: number
  earnings_window: 'day' | 'week' | 'month'
  sim_day: number
  preview_empty: number
  employer_id: string | null
  pay_cycle: 'weekly' | 'fortnightly' | 'monthly' | null
  shift_sync_method: 'invite_code' | 'work_email' | 'sample_sync' | 'csv_upload' | 'demo_connector' | null
  work_email: string | null
  /** Family Pot: share of finished shifts moved to the family pot, owed at payday. */
  family_shared?: number
}

export interface EmployerRow {
  id: string
  name: string
  invite_code: string
  work_email_domain: string
  pay_cycle: 'weekly' | 'fortnightly' | 'monthly'
  hourly_rate: number
  status: 'pilot'
  created_at: number
  updated_at: number
}

export interface WorkShiftRow {
  id: string
  user_id: string
  sim_month: number
  day_index: number
  label: string
  start_time: string
  end_time: string
  hours_hundredths: number
  hourly_rate: number
  earned_amount: number
  status: 'scheduled' | 'in_progress' | 'completed'
  completed_at: number | null
  punched_in: number
  punched_out: number
  tips_amount: number
  bonus_amount: number
}

export interface EarnedDrawRow {
  id: string
  user_id: string
  sim_month: number
  day_index: number
  amount: number
  fee: number
  settled: number
  created_at: number
}

export interface UserSnapshot {
  user: UserRow
  balances: { wallet: number; invested: number; credit: number }
  creditLine: CreditLineRow | null
  drawdowns: DrawdownRow[]
  instalments: InstalmentRow[]
  savingMonths: number[]
  investments: InvestmentRow[]
  openPayments: PaymentRow[]
  workLink: WorkLinkRow | null
  employer: EmployerRow | null
  shifts: WorkShiftRow[]
  earnedDraws: EarnedDrawRow[]
  scoreHistory: { month: number; score: number }[]
  activity: ActivityRow[]
  marketplaceHoldings: MarketplaceHoldingRow[]
}

/**
 * Loads everything needed to make (or display) a decision for one person in
 * ONE round trip (a read batch is a single consistent SQLite transaction).
 */
export async function loadSnapshot(db: D1Database, userId: string, options: { full: boolean }): Promise<UserSnapshot | null> {
  const q = (sql: string) => db.prepare(sql).bind(userId)
  const statements = [
    q("SELECT * FROM users WHERE id = ? AND status = 'active'"),
    q('SELECT id, balance FROM ledger_accounts WHERE owner_user_id = ?'),
    q('SELECT * FROM credit_lines WHERE user_id = ?'),
    q("SELECT * FROM drawdowns WHERE user_id = ? AND status IN ('active', 'repaid') ORDER BY created_at"),
    q(
      `SELECT i.* FROM instalments i JOIN drawdowns d ON d.id = i.drawdown_id
       WHERE d.user_id = ? AND d.status IN ('active', 'repaid') ORDER BY d.created_at, i.n`,
    ),
    q('SELECT month FROM saving_months WHERE user_id = ? ORDER BY month'),
    q(
      `SELECT inv.*, o.title, o.public_ref, o.category, o.round, o.kyc_verified, o.affordability_verified
       FROM investments inv JOIN opportunities o ON o.id = inv.opportunity_id
       WHERE inv.user_id = ? AND inv.status IN ('active', 'completed') ORDER BY inv.created_at DESC`,
    ),
    q("SELECT * FROM payments WHERE user_id = ? AND status IN ('pending', 'processing') ORDER BY created_at"),
    q('SELECT * FROM work_links WHERE user_id = ?'),
    q('SELECT * FROM work_shifts WHERE user_id = ? ORDER BY sim_month, day_index, start_time'),
    q('SELECT * FROM earned_draws WHERE user_id = ? ORDER BY created_at'),
    q(`SELECT e.* FROM employers e JOIN work_links w ON w.employer_id = e.id WHERE w.user_id = ?`),
    q(
      `SELECT h.id, h.product_id, p.name AS product_name, pt.name AS partner_name, p.category, h.amount, h.fee, h.created_at
       FROM marketplace_holdings h
       JOIN marketplace_products p ON p.id = h.product_id
       JOIN marketplace_partners pt ON pt.id = p.partner_id
       WHERE h.user_id = ? ORDER BY h.created_at DESC`,
    ),
  ]
  if (options.full) {
    statements.push(
      q('SELECT month, score FROM score_history WHERE user_id = ? ORDER BY month'),
      q('SELECT id, sim_month, kind, title, detail, amount, currency, created_at FROM activity WHERE user_id = ? ORDER BY created_at DESC, seq DESC LIMIT 25'),
    )
  }
  const r = await db.batch(statements)
  const rows = <T>(i: number) => (r[i]?.results ?? []) as T[]
  const user = rows<UserRow>(0)[0]
  if (!user) return null
  const accounts = new Map(rows<{ id: string; balance: number }>(1).map((a) => [a.id, a.balance]))
  const cur = user.currency
  return {
    user,
    balances: {
      wallet: accounts.get(userAccount(userId, 'wallet', cur)) ?? 0,
      invested: accounts.get(userAccount(userId, 'invested', cur)) ?? 0,
      credit: accounts.get(userAccount(userId, 'credit', cur)) ?? 0,
    },
    creditLine: rows<CreditLineRow>(2)[0] ?? null,
    drawdowns: rows<DrawdownRow>(3),
    instalments: rows<InstalmentRow>(4),
    savingMonths: rows<{ month: number }>(5).map((m) => m.month),
    investments: rows<InvestmentRow>(6),
    openPayments: rows<PaymentRow>(7),
    workLink: rows<WorkLinkRow>(8)[0] ?? null,
    employer: rows<EmployerRow>(11)[0] ?? null,
    shifts: rows<WorkShiftRow>(9),
    earnedDraws: rows<EarnedDrawRow>(10),
    marketplaceHoldings: rows<MarketplaceHoldingRow>(12),
    scoreHistory: options.full ? rows<{ month: number; score: number }>(13) : [],
    activity: options.full ? rows<ActivityRow>(14) : [],
  }
}

export const activeDrawdown = (s: UserSnapshot) => s.drawdowns.find((d) => d.status === 'active') ?? null
export const instalmentsOf = (s: UserSnapshot, drawdownId: string) => s.instalments.filter((i) => i.drawdown_id === drawdownId)

export function trustInputOf(s: UserSnapshot, overrides: Partial<TrustInput> = {}): TrustInput {
  return {
    month: s.user.sim_month,
    identityVerified: s.user.identity_status === 'passed',
    savingMonths: s.savingMonths,
    instalmentStatuses: s.instalments.map((i) => i.status),
    autopay: s.user.autopay === 1,
    hasActiveDrawdown: activeDrawdown(s) !== null,
    ...overrides,
  }
}

/** Money committed to pending outbound payments (already reserved out of the wallet). */
export const pendingWithdrawals = (s: UserSnapshot) => s.openPayments.filter((p) => p.direction === 'outbound').reduce((a, p) => a + p.amount, 0)
export const pendingDeposits = (s: UserSnapshot) => s.openPayments.filter((p) => p.direction === 'inbound').reduce((a, p) => a + p.amount, 0)
