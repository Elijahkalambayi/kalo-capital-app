import type { Currency, MinorUnits } from '@kalo/shared'
import { assertMinorUnits } from '@kalo/shared'
import type { Batch } from '../../infra/db'
import { LedgerInvariantError } from '../../infra/db'
import { newId } from '../../infra/ids'

/**
 * Double-entry ledger writer.
 *
 * Sign convention: an account's balance is the SUM of its postings. Every
 * journal entry's postings sum to exactly zero, so money is never created or
 * destroyed - it only moves between accounts. User asset accounts (wallet,
 * invested) may not go negative (DB CHECK). The user's credit account is a
 * liability mirror: its balance is minus the amount owed.
 *
 * Integrity is enforced three times: here (before writing), by the
 * `journal_entry_totals` CHECK inside the same transaction, and by the
 * reconciliation job that re-derives every balance from postings.
 */

export type UserAccountKind = 'wallet' | 'invested' | 'credit'
export type SystemAccountName =
  | 'promotions'
  | 'interest_income'
  | 'borrower_interest'
  | 'payouts_in_flight'
  | 'demo_reset'
  | 'kalo_pot'
  | 'loan_book'
  | 'pot_claims'
  | 'pot_reserve'
  | 'marketplace_partners'
  | 'marketplace_fees'
  | 'family_spend'

export const userAccount = (userId: string, kind: UserAccountKind, currency: Currency) => `user:${userId}:${kind}:${currency}`
export const systemAccount = (name: SystemAccountName, currency: Currency) => `system:${name}:${currency}`
export const externalAccount = (provider: string, currency: Currency) => `external:${provider}:${currency}`

export type EntryKind =
  | 'welcome_grant'
  | 'deposit'
  | 'deposit_reversal'
  | 'withdrawal_reserve'
  | 'withdrawal_settle'
  | 'withdrawal_release'
  | 'withdrawal_reversal'
  | 'investment'
  | 'investment_repayment'
  | 'pot_topup'
  | 'pot_seed'
  | 'pot_release'
  | 'earned_draw'
  | 'earned_payday'
  | 'credit_drawdown'
  | 'credit_repayment'
  | 'credit_settlement'
  | 'demo_reset'
  | 'account_closure'
  | 'marketplace_payin'
  | 'family_contribution'
  | 'family_spend'
  | 'family_payday'

export interface Posting {
  account: string
  amount: MinorUnits
}

export interface EntrySpec {
  kind: EntryKind
  description: string
  currency: Currency
  postings: Posting[]
  userId?: string | null
  simMonth?: number | null
  paymentId?: string | null
  provider?: string | null
  externalRef?: string | null
  idempotencyKey?: string | null
  now: number
}

/** Validates a set of postings; throws LedgerInvariantError on any violation. */
export function assertBalanced(postings: readonly Posting[]): void {
  if (postings.length < 2) throw new LedgerInvariantError('An entry needs at least two postings.')
  let total = 0
  for (const p of postings) {
    assertMinorUnits(p.amount)
    if (p.amount === 0) throw new LedgerInvariantError(`Zero posting to ${p.account}.`)
    total += p.amount
  }
  if (total !== 0) throw new LedgerInvariantError(`Entry does not balance (total ${total}).`)
}

/** Adds one journal entry and its postings to the batch. Returns the entry id. */
export function postEntry(batch: Batch, spec: EntrySpec): string {
  assertBalanced(spec.postings)
  const entryId = newId('je')
  batch.add(
    `INSERT INTO journal_entries (id, user_id, kind, description, currency, sim_month, payment_id, provider, external_ref, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entryId,
    spec.userId ?? null,
    spec.kind,
    spec.description,
    spec.currency,
    spec.simMonth ?? null,
    spec.paymentId ?? null,
    spec.provider ?? null,
    spec.externalRef ?? null,
    spec.idempotencyKey ?? null,
    spec.now,
  )
  for (const p of spec.postings) {
    batch.add(
      'INSERT INTO postings (entry_id, account_id, amount, currency, created_at) VALUES (?, ?, ?, ?, ?)',
      entryId,
      p.account,
      p.amount,
      spec.currency,
      spec.now,
    )
  }
  // Database-side double-entry check, computed from what was actually written.
  batch.add(
    'INSERT INTO journal_entry_totals (entry_id, total, posting_count) SELECT ?, COALESCE(SUM(amount), 0), COUNT(*) FROM postings WHERE entry_id = ?',
    entryId,
    entryId,
  )
  return entryId
}

/** Convenience for the common two-legged transfer `from -> to`. */
export function transfer(from: string, to: string, amount: MinorUnits): Posting[] {
  return [
    { account: from, amount: -amount },
    { account: to, amount },
  ]
}

/** Creates a person's ledger accounts for one currency. */
export function openUserAccounts(batch: Batch, userId: string, currency: Currency, now: number): void {
  const rows: [UserAccountKind, number][] = [
    ['wallet', 0],
    ['invested', 0],
    ['credit', 1],
  ]
  for (const [kind, allowNegative] of rows) {
    batch.add(
      'INSERT OR IGNORE INTO ledger_accounts (id, owner_user_id, kind, currency, allow_negative, balance, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      userAccount(userId, kind, currency),
      userId,
      `user_${kind}`,
      currency,
      allowNegative,
      now,
    )
  }
}
