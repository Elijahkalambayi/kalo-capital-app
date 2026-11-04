import type { Currency, LedgerCheckDTO } from '@kalo/shared'
import { ENABLED_CURRENCIES } from '@kalo/shared'
import { providersByName } from '../../adapters/registry'
import { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { externalAccount } from '../ledger/ledger'
import type { StatementLine } from '../ports'
import type { PaymentRow } from '../services/snapshot'

/**
 * Ledger self-check: every cached balance equals the sum of its postings, and
 * every journal entry sums to zero. Scope to one person or the whole book.
 */
export async function ledgerCheck(db: D1Database, now: number, userId?: string): Promise<LedgerCheckDTO> {
  const scope = userId ? 'WHERE a.owner_user_id = ?' : ''
  const bind = <T extends D1PreparedStatement>(s: T) => (userId ? s.bind(userId) : s)
  const [accounts, unbalanced, counts] = await db.batch([
    bind(
      db.prepare(
        `SELECT a.id, a.kind, a.currency, a.balance AS cached, COALESCE((SELECT SUM(p.amount) FROM postings p WHERE p.account_id = a.id), 0) AS posted
         FROM ledger_accounts a ${scope} ORDER BY a.id`,
      ),
    ),
    bind(
      db.prepare(
        `SELECT e.id FROM journal_entries e JOIN postings p ON p.entry_id = e.id ${userId ? 'WHERE e.user_id = ?' : ''}
         GROUP BY e.id HAVING SUM(p.amount) <> 0 OR COUNT(p.id) < 2`,
      ),
    ),
    bind(
      db.prepare(
        `SELECT (SELECT COUNT(*) FROM journal_entries e ${userId ? 'WHERE e.user_id = ?1' : ''}) AS entries,
                (SELECT COUNT(*) FROM postings p JOIN journal_entries e ON e.id = p.entry_id ${userId ? 'WHERE e.user_id = ?1' : ''}) AS postings`,
      ),
    ),
  ])
  const rows = (accounts?.results ?? []) as { id: string; kind: string; currency: Currency; cached: number; posted: number }[]
  const list = rows.map((a) => ({ id: a.id, kind: a.kind, currency: a.currency, cachedBalance: a.cached, postedBalance: a.posted, ok: a.cached === a.posted }))
  const bad = ((unbalanced?.results ?? []) as { id: string }[]).map((r) => r.id)
  const c = (counts?.results[0] ?? { entries: 0, postings: 0 }) as { entries: number; postings: number }
  return { ok: bad.length === 0 && list.every((a) => a.ok), checkedAt: now, entries: c.entries, postings: c.postings, accounts: list, unbalancedEntries: bad }
}

export type DiscrepancyKind =
  'missing_in_provider' | 'missing_in_ledger' | 'amount_mismatch' | 'status_mismatch' | 'safeguarding_mismatch' | 'cached_balance_mismatch' | 'unbalanced_entry'

export interface Discrepancy {
  kind: DiscrepancyKind
  ref: string
  expected: string | null
  actual: string | null
  detail: string
}

export interface ReconciliationReport {
  runId: string
  provider: string
  status: 'ok' | 'discrepancies' | 'error'
  checkedPayments: number
  statementLines: number
  discrepancies: Discrepancy[]
  safeguarding: { currency: Currency; ledger: number; provider: number }[]
}

/** Our status implied by a provider statement line. */
function compatible(ours: PaymentRow['status'], theirs: StatementLine['status']): boolean {
  if (ours === theirs) return true
  // We record `pending` before the provider sees it, and a webhook may still be in flight.
  if (theirs === 'processing') return ours === 'pending'
  return false
}

/**
 * Compares the ledger (source of truth) against the provider's statement and
 * safeguarded balance. Reports, never silently "fixes": a human reviews items.
 * (Stuck `processing` payments are separately resolved by the polling job.)
 */
export async function reconcile(deps: Deps, providerName: string, trigger: 'cron' | 'admin' | 'test'): Promise<ReconciliationReport> {
  const provider = providersByName(deps, providerName)
  const runId = newId('rec')
  const startedAt = deps.now()
  await deps.db
    .prepare("INSERT INTO reconciliation_runs (id, started_at, trigger, provider, status) VALUES (?, ?, ?, ?, 'running')")
    .bind(runId, startedAt, trigger, providerName)
    .run()
  const discrepancies: Discrepancy[] = []
  const safeguarding: ReconciliationReport['safeguarding'] = []
  let checkedPayments = 0
  let statementLines = 0
  let status: ReconciliationReport['status']
  try {
    const statement = await provider.payments.listTransactions({ since: 0 })
    statementLines = statement.length
    const { results: payments } = await deps.db.prepare('SELECT * FROM payments WHERE provider = ?').bind(providerName).all<PaymentRow>()
    checkedPayments = payments.length
    const byRef = new Map(payments.filter((p) => p.external_ref).map((p) => [p.external_ref as string, p]))
    const byId = new Map(payments.map((p) => [p.id, p]))
    const seen = new Set<string>()

    for (const line of statement) {
      const ours = byRef.get(line.externalRef) ?? byId.get(line.clientReference)
      if (!ours) {
        discrepancies.push({
          kind: 'missing_in_ledger',
          ref: line.externalRef,
          expected: null,
          actual: `${line.status} ${line.amount}`,
          detail: 'Provider has a transaction we never recorded.',
        })
        continue
      }
      seen.add(ours.id)
      if (ours.amount !== line.amount || ours.currency !== line.currency)
        discrepancies.push({
          kind: 'amount_mismatch',
          ref: ours.id,
          expected: `${ours.amount} ${ours.currency}`,
          actual: `${line.amount} ${line.currency}`,
          detail: 'Amounts differ.',
        })
      if (!compatible(ours.status, line.status))
        discrepancies.push({
          kind: 'status_mismatch',
          ref: ours.id,
          expected: ours.status,
          actual: line.status,
          detail: 'Ledger and provider disagree on the outcome.',
        })
    }
    for (const p of payments) {
      // Pending without a ref has not reached the provider yet; failed-before-submission never will.
      if (seen.has(p.id) || !p.external_ref) continue
      if (p.status === 'settled' || p.status === 'processing' || p.status === 'reversed')
        discrepancies.push({
          kind: 'missing_in_provider',
          ref: p.id,
          expected: p.status,
          actual: null,
          detail: 'We recorded a provider payment the provider does not report.',
        })
    }

    // Safeguarding: money the provider holds for us == money our ledger says came in net of payouts.
    for (const currency of ENABLED_CURRENCIES) {
      const ext = await deps.db
        .prepare('SELECT balance FROM ledger_accounts WHERE id = ?')
        .bind(externalAccount(providerName, currency))
        .first<{ balance: number }>()
      const ledgerHeld = -(ext?.balance ?? 0)
      const providerHeld = await provider.accounts.getSafeguardedBalance(currency)
      safeguarding.push({ currency, ledger: ledgerHeld, provider: providerHeld })
      if (ledgerHeld !== providerHeld)
        discrepancies.push({
          kind: 'safeguarding_mismatch',
          ref: `${providerName}:${currency}`,
          expected: String(ledgerHeld),
          actual: String(providerHeld),
          detail: 'Safeguarded balance differs from the ledger.',
        })
    }

    const check = await ledgerCheck(deps.db, deps.now())
    for (const a of check.accounts.filter((x) => !x.ok))
      discrepancies.push({
        kind: 'cached_balance_mismatch',
        ref: a.id,
        expected: String(a.postedBalance),
        actual: String(a.cachedBalance),
        detail: 'Cached balance differs from postings.',
      })
    for (const e of check.unbalancedEntries)
      discrepancies.push({ kind: 'unbalanced_entry', ref: e, expected: '0', actual: null, detail: 'Entry does not sum to zero.' })
    status = discrepancies.length ? 'discrepancies' : 'ok'
  } catch (err) {
    status = 'error'
    discrepancies.push({
      kind: 'missing_in_provider',
      ref: providerName,
      expected: null,
      actual: null,
      detail: `Run failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
    })
  }

  const batch = new Batch(deps.db)
  for (const d of discrepancies.slice(0, 500))
    batch.add(
      'INSERT INTO reconciliation_items (run_id, kind, ref, expected, actual, detail) VALUES (?, ?, ?, ?, ?, ?)',
      runId,
      d.kind,
      d.ref,
      d.expected,
      d.actual,
      d.detail,
    )
  batch.add(
    'UPDATE reconciliation_runs SET finished_at = ?, status = ?, summary = ? WHERE id = ?',
    deps.now(),
    status,
    JSON.stringify({ checkedPayments, statementLines, discrepancies: discrepancies.length, safeguarding }),
    runId,
  )
  await batch.commit()
  return { runId, provider: providerName, status, checkedPayments, statementLines, discrepancies, safeguarding }
}
