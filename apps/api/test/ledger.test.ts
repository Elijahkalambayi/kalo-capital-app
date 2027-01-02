import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { assertBalanced, openUserAccounts, postEntry, systemAccount, transfer, userAccount } from '../src/domain/ledger/ledger'
import { Batch, LedgerInvariantError } from '../src/infra/db'
import { AppError } from '../src/http/errors'
import { Client, globalPostingSum, uniq } from './helpers'

async function freshAccounts() {
  const uid = uniq('usr')
  const b = new Batch(env.DB)
  b.add(
    "INSERT INTO users (id, email, password_hash, sim_epoch, currency, created_at, updated_at) VALUES (?, ?, 'x', 0, 'GBP', 0, 0)",
    uid,
    `${uid}@example.test`,
  )
  openUserAccounts(b, uid, 'GBP', 0)
  await b.commit()
  return { uid, wallet: userAccount(uid, 'wallet', 'GBP'), credit: userAccount(uid, 'credit', 'GBP'), promo: systemAccount('promotions', 'GBP') }
}
const balance = async (id: string) => (await env.DB.prepare('SELECT balance FROM ledger_accounts WHERE id = ?').bind(id).first<{ balance: number }>())!.balance

describe('ledger invariants', () => {
  it('rejects unbalanced, single-leg, zero and fractional postings in code', () => {
    expect(() =>
      assertBalanced([
        { account: 'a', amount: 100 },
        { account: 'b', amount: -99 },
      ]),
    ).toThrow(LedgerInvariantError)
    expect(() =>
      assertBalanced([
        { account: 'a', amount: 0 },
        { account: 'b', amount: 0 },
      ]),
    ).toThrow(LedgerInvariantError)
    expect(() => assertBalanced([{ account: 'a', amount: 1 }])).toThrow(LedgerInvariantError)
    expect(() =>
      assertBalanced([
        { account: 'a', amount: 1.5 },
        { account: 'b', amount: -1.5 },
      ]),
    ).toThrow()
    expect(() => assertBalanced(transfer('a', 'b', 250))).not.toThrow()
  })

  it('the DATABASE refuses an unbalanced entry even if application code is bypassed', async () => {
    const { wallet, promo } = await freshAccounts()
    const before = await balance(wallet)
    const entry = uniq('je')
    const b = new Batch(env.DB)
    b.add("INSERT INTO journal_entries (id, kind, description, currency, created_at) VALUES (?, 'welcome_grant', 'bad', 'GBP', 0)", entry)
    b.add("INSERT INTO postings (entry_id, account_id, amount, currency, created_at) VALUES (?, ?, 500, 'GBP', 0)", entry, wallet)
    b.add("INSERT INTO postings (entry_id, account_id, amount, currency, created_at) VALUES (?, ?, -499, 'GBP', 0)", entry, promo)
    b.add('INSERT INTO journal_entry_totals (entry_id, total, posting_count) SELECT ?, SUM(amount), COUNT(*) FROM postings WHERE entry_id = ?', entry, entry)
    await expect(b.commit()).rejects.toThrow()
    // Whole batch rolled back: no entry, no postings, balance unchanged.
    expect(await env.DB.prepare('SELECT COUNT(*) c FROM journal_entries WHERE id = ?').bind(entry).first('c')).toBe(0)
    expect(await balance(wallet)).toBe(before)
  })

  it('balances are derived from postings and the whole book sums to zero', async () => {
    const { wallet, promo } = await freshAccounts()
    const b = new Batch(env.DB)
    postEntry(b, { kind: 'welcome_grant', description: 't', currency: 'GBP', now: 0, postings: transfer(promo, wallet, 1234) })
    postEntry(b, { kind: 'welcome_grant', description: 't', currency: 'GBP', now: 0, postings: transfer(wallet, promo, 234) })
    await b.commit()
    expect(await balance(wallet)).toBe(1000)
    const posted = await env.DB.prepare('SELECT SUM(amount) s FROM postings WHERE account_id = ?').bind(wallet).first('s')
    expect(posted).toBe(1000)
    expect(await globalPostingSum()).toBe(0)
  })

  it('a wallet can never go negative (CHECK constraint), and the failed batch changes nothing', async () => {
    const { wallet, promo } = await freshAccounts()
    const b = new Batch(env.DB)
    postEntry(b, { kind: 'welcome_grant', description: 't', currency: 'GBP', now: 0, postings: transfer(promo, wallet, 500) })
    await b.commit()
    const over = new Batch(env.DB)
    postEntry(over, { kind: 'welcome_grant', description: 't', currency: 'GBP', now: 0, postings: transfer(wallet, promo, 501) })
    const err = await over.commit().catch((e) => e)
    expect(err).toBeInstanceOf(AppError)
    expect((err as AppError).code).toBe('insufficient_funds')
    expect(await balance(wallet)).toBe(500)
  })

  it('credit accounts may be negative (money owed)', async () => {
    const { credit, wallet } = await freshAccounts()
    const b = new Batch(env.DB)
    postEntry(b, { kind: 'credit_drawdown', description: 't', currency: 'GBP', now: 0, postings: transfer(credit, wallet, 700) })
    await b.commit()
    expect(await balance(credit)).toBe(-700)
  })

  it('the journal and postings are append-only', async () => {
    const { wallet, promo } = await freshAccounts()
    const b = new Batch(env.DB)
    const id = postEntry(b, { kind: 'welcome_grant', description: 't', currency: 'GBP', now: 0, postings: transfer(promo, wallet, 10) })
    await b.commit()
    await expect(env.DB.prepare('UPDATE postings SET amount = 999 WHERE entry_id = ?').bind(id).run()).rejects.toThrow(/append_only/)
    await expect(env.DB.prepare('DELETE FROM postings WHERE entry_id = ?').bind(id).run()).rejects.toThrow(/append_only/)
    await expect(env.DB.prepare("UPDATE journal_entries SET description = 'x' WHERE id = ?").bind(id).run()).rejects.toThrow(/append_only/)
    await env.DB.prepare("INSERT INTO audit_log (at, actor_type, action) VALUES (0, 'system', 'test')").run()
    await expect(env.DB.prepare('DELETE FROM audit_log').run()).rejects.toThrow(/append_only/)
    await expect(env.DB.prepare("UPDATE audit_log SET action = 'x'").run()).rejects.toThrow(/append_only/)
  })

  it('a tampered cached balance is detected by the ledger self-check', async () => {
    const { wallet, promo } = await freshAccounts()
    const b = new Batch(env.DB)
    postEntry(b, { kind: 'welcome_grant', description: 't', currency: 'GBP', now: 0, postings: transfer(promo, wallet, 300) })
    await b.commit()
    await env.DB.prepare('UPDATE ledger_accounts SET balance = 1000000 WHERE id = ?').bind(wallet).run()
    const { ledgerCheck } = await import('../src/domain/reconciliation/reconcile')
    const uid = wallet.split(':')[1]
    const check = await ledgerCheck(env.DB, Date.now(), uid)
    expect(check.ok).toBe(false)
    expect(check.accounts.find((a) => a.id === wallet)).toMatchObject({ cachedBalance: 1000000, postedBalance: 300, ok: false })
    await env.DB.prepare('UPDATE ledger_accounts SET balance = 300 WHERE id = ?').bind(wallet).run()
  })

  it('a posting in the wrong currency is refused', async () => {
    const { wallet, promo } = await freshAccounts()
    const b = new Batch(env.DB)
    postEntry(b, { kind: 'welcome_grant', description: 't', currency: 'USD', now: 0, postings: transfer(promo, wallet, 10) })
    await expect(b.commit()).rejects.toThrow()
  })

  it('after a full user journey the per-user ledger check passes', async () => {
    const c = new Client()
    await c.onboard()
    await c.money('/v1/me/wallet/deposits', { amount: 2500, currency: 'GBP' })
    await c.money('/v1/me/wallet/withdrawals', { amount: 700, currency: 'GBP' })
    const check = await c.ledgerOk()
    expect(check.ok).toBe(true)
    expect(check.unbalancedEntries).toEqual([])
    expect((await c.state()).balances.wallet).toBe(10000 + 2500 - 700)
  })

  it('a marketplace pay-in is a balanced journal entry and leaves the book at zero', async () => {
    const c = new Client()
    await c.onboard()
    const pay = await c.money('/v1/me/marketplace/pay', { productId: 'prd_demo_phone', amount: 499, currency: 'GBP' })
    expect(pay.status).toBe(201)
    expect(pay.json.result.fee).toBe(50)
    expect((await c.ledgerOk()).ok).toBe(true)
    expect(await globalPostingSum()).toBe(0)
    const entry = await env.DB.prepare("SELECT kind FROM journal_entries WHERE user_id = ? AND kind = 'marketplace_payin'")
      .bind(c.userId)
      .first<{ kind: string }>()
    expect(entry?.kind).toBe('marketplace_payin')
  })
})
