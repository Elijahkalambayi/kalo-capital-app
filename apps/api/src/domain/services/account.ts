import { LIMITS, creditInstalmentPrincipal, formatMoney } from '@kalo/shared'
import { AppError, invalidState } from '../../http/errors'
import { verifyPassword } from '../../infra/crypto'
import type { Deps } from '../deps'
import type { EntryKind, Posting } from '../ledger/ledger'
import { postEntry, systemAccount, transfer, userAccount } from '../ledger/ledger'
import { ActivityWriter, audit } from './journal'
import type { Batch } from '../../infra/db'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { releasePotPrincipal, restorePotPrincipal } from './pot'
import { instalmentsOf, type UserSnapshot } from './snapshot'

/** Moves every non-zero user balance to the demo_reset system account in one balanced entry. */
function zeroBalances(batch: Batch, snap: UserSnapshot, kind: EntryKind, description: string, now: number): string | null {
  const userId = snap.user.id
  const cur = snap.user.currency
  const postings: Posting[] = []
  let offset = 0
  for (const [kindName, balance] of [
    ['wallet', snap.balances.wallet],
    ['invested', snap.balances.invested],
    ['credit', snap.balances.credit],
  ] as const) {
    if (balance === 0) continue
    postings.push({ account: userAccount(userId, kindName, cur), amount: -balance })
    offset += balance
  }
  if (postings.length === 0) return null
  if (offset !== 0) postings.push({ account: systemAccount('demo_reset', cur), amount: offset })
  if (postings.length < 2) return null
  return postEntry(batch, { kind, description, currency: cur, userId, simMonth: snap.user.sim_month, now, postings })
}

/**
 * Resets the simulation (keeps the login and onboarding). Nothing is deleted
 * from the ledger: balances are moved out by a journal entry and old
 * investments/drawdowns are marked `closed` for the audit trail.
 */
export async function resetDemo(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ welcomeGranted: number }> => {
    if (snap.openPayments.length) throw new AppError('payment_in_progress', 'Wait for your pending payment to finish before resetting.')
    const cur = snap.user.currency
    zeroBalances(batch, snap, 'demo_reset', 'Demo reset', now)
    // Keep the shared pot whole: return undrawn lender principal and any outstanding borrower principal.
    const lenderLeft = snap.investments.filter((i) => i.status === 'active').reduce((a, i) => a + (i.principal - i.principal_returned), 0)
    releasePotPrincipal(batch, cur, lenderLeft, now, userId, snap.user.sim_month, 'Demo reset: lender principal released from pot')
    for (const d of snap.drawdowns.filter((x) => x.status === 'active')) {
      const unpaid = instalmentsOf(snap, d.id).filter((i) => i.status === 'upcoming' || i.status === 'missed')
      const principalLeft = unpaid.reduce((a, i) => a + creditInstalmentPrincipal(d.principal, d.term, i.n), 0)
      restorePotPrincipal(batch, cur, principalLeft, now, userId, snap.user.sim_month, 'Demo reset: drawn principal returned to pot')
    }
    batch.add("UPDATE investments SET status = 'closed' WHERE user_id = ? AND status <> 'closed'", userId)
    batch.add("UPDATE drawdowns SET status = 'closed' WHERE user_id = ? AND status <> 'closed'", userId)
    if (snap.workLink?.drawn)
      restorePotPrincipal(batch, cur, snap.workLink.drawn, now, userId, snap.user.sim_month, 'Demo reset: earned-pay principal returned to pot')
    for (const table of [
      'credit_lines',
      'saving_months',
      'score_history',
      'activity',
      'earned_draws',
      'work_shifts',
      'work_links',
      'employer_staff',
      'marketplace_holdings',
      'family_notices',
    ])
      batch.add(`DELETE FROM ${table} WHERE user_id = ?`, userId)
    batch.add('UPDATE users SET sim_month = 0, sim_epoch = ? WHERE id = ?', now, userId)
    let granted = 0
    const activity = new ActivityWriter(batch, userId, now, cur)
    if (snap.user.onboarded === 1) {
      granted = LIMITS.welcomeGrant
      const entry = postEntry(batch, {
        kind: 'welcome_grant',
        description: 'Welcome test money (after reset)',
        currency: cur,
        userId,
        simMonth: 0,
        now,
        postings: transfer(systemAccount('promotions', cur), userAccount(userId, 'wallet', cur), granted),
      })
      activity.add(0, 'reset', 'Demo reset', `Fresh start with ${formatMoney(granted, cur)} test money`, granted, entry)
    }
    audit(batch, { actorType: 'user', actorId: userId, action: 'account.reset', requestId: meta.requestId, ipHash: meta.ipHash, now })
    return {
      result: { welcomeGranted: granted },
      message: granted ? `Demo reset. ${formatMoney(granted, cur)} test money is back in your wallet.` : 'Demo reset.',
    }
  })
}

/** Closes the account: balances zeroed via the ledger, personal data anonymised, sessions revoked. */
export async function deleteAccount(deps: Deps, userId: string, password: string, meta: RequestMeta) {
  return runUserMutation(deps, userId, null, async (snap, batch, now): Promise<MutationOutcome<{ deleted: true }>> => {
    if (!(await verifyPassword(password, snap.user.password_hash))) throw new AppError('invalid_credentials', 'That password is not right.')
    if (snap.openPayments.length) throw new AppError('payment_in_progress', 'Wait for your pending payment to finish first.')
    if (snap.drawdowns.some((d) => d.status === 'active')) throw invalidState('Repay or settle your credit before deleting your account.')
    if (snap.workLink?.drawn) throw invalidState('Wait for payday to clear your earned-pay draw before deleting your account.')
    batch.add('DELETE FROM marketplace_holdings WHERE user_id = ?', userId)
    zeroBalances(batch, snap, 'account_closure', 'Account closed', now)
    const lenderLeft = snap.investments.filter((i) => i.status === 'active').reduce((a, i) => a + (i.principal - i.principal_returned), 0)
    releasePotPrincipal(batch, snap.user.currency, lenderLeft, now, userId, snap.user.sim_month, 'Account closed: lender principal released from pot')
    batch.add('DELETE FROM employer_staff WHERE user_id = ?', userId)
    batch.add("UPDATE users SET status = 'deleted', email = ?, name = '', password_hash = '!' WHERE id = ?", `deleted+${userId}@invalid.kalo`, userId)
    batch.add("UPDATE sessions SET revoked_at = ?, revoke_reason = 'account_deleted' WHERE user_id = ? AND revoked_at IS NULL", now, userId)
    audit(batch, { actorType: 'user', actorId: userId, action: 'account.delete', requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { deleted: true }, message: 'Your demo account has been deleted.' }
  })
}

/** Data export (subject-access style): everything we hold about the person. */
export async function exportAccount(deps: Deps, userId: string) {
  const q = (sql: string) => deps.db.prepare(sql).bind(userId)
  const [user, entries, postings, payments, activity, investments, drawdowns, marketplaceHoldings] = await deps.db.batch([
    q(
      'SELECT id, email, name, goal, roles, risk, identity_status, onboarded, sim_month, autopay, hide_balances, currency, created_at, terms_version, terms_accepted_at FROM users WHERE id = ?',
    ),
    q(
      'SELECT id, kind, description, currency, sim_month, payment_id, provider, external_ref, created_at FROM journal_entries WHERE user_id = ? ORDER BY created_at',
    ),
    q('SELECT p.entry_id, p.account_id, p.amount, p.currency FROM postings p JOIN journal_entries e ON e.id = p.entry_id WHERE e.user_id = ? ORDER BY p.id'),
    q(
      'SELECT id, direction, amount, currency, status, provider, external_ref, failure_reason, created_at, updated_at FROM payments WHERE user_id = ? ORDER BY created_at',
    ),
    q('SELECT sim_month, kind, title, detail, amount, currency, created_at FROM activity WHERE user_id = ? ORDER BY created_at, seq'),
    q('SELECT * FROM investments WHERE user_id = ? ORDER BY created_at'),
    q('SELECT * FROM drawdowns WHERE user_id = ? ORDER BY created_at'),
    q('SELECT * FROM marketplace_holdings WHERE user_id = ? ORDER BY created_at'),
  ])
  const byEntry = new Map<string, unknown[]>()
  for (const p of (postings?.results ?? []) as { entry_id: string }[]) {
    const list = byEntry.get(p.entry_id) ?? []
    list.push(p)
    byEntry.set(p.entry_id, list)
  }
  return {
    exportedAt: deps.now(),
    notice: 'Prototype export. All amounts are test money in minor units (pence).',
    user: user?.results[0] ?? null,
    ledgerEntries: ((entries?.results ?? []) as { id: string }[]).map((e) => ({ ...e, postings: byEntry.get(e.id) ?? [] })),
    payments: payments?.results ?? [],
    investments: investments?.results ?? [],
    drawdowns: drawdowns?.results ?? [],
    marketplaceHoldings: marketplaceHoldings?.results ?? [],
    activity: activity?.results ?? [],
  }
}
