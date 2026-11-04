import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { Client, globalPostingSum } from './helpers'

async function creditReady() {
  const c = new Client()
  await c.onboard()
  await c.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' }) // a saving month lifts the score over 35
  return c
}
const advance = (c: Client) => c.call('POST', '/v1/me/simulation/advance-month', {})

describe('credit lifecycle', () => {
  it('applies transparently, draws, repays and settles early with a rebate', async () => {
    const c = await creditReady()
    const apply = await c.call('POST', '/v1/me/credit/apply', {})
    expect(apply.status).toBe(200)
    const credit = apply.json.state.credit
    expect(credit.status).toBe('approved')
    expect(credit.limit).toBe(5000)
    expect(credit.reasons.length).toBeGreaterThan(0)

    expect((await c.money('/v1/me/credit/draw', { amount: 5001, term: 3 })).status).toBe(422)
    expect((await c.money('/v1/me/credit/draw', { amount: 5000, term: 4 })).status).toBe(400)
    const draw = await c.money('/v1/me/credit/draw', { amount: 5000, term: 3 })
    expect(draw.status).toBe(201)
    const dd = draw.json.state.credit.activeDrawdown!
    expect(dd.instalments).toHaveLength(3)
    expect(dd.instalments.reduce((a: number, i: any) => a + i.amount, 0)).toBe(dd.totalRepayable)
    expect(draw.json.state.balances.wallet).toBe(11000 + 5000)
    expect(draw.json.state.balances.creditOutstanding).toBe(dd.totalRepayable)
    // A second drawdown while one is active is refused.
    expect((await c.money('/v1/me/credit/draw', { amount: 500, term: 3 })).status).toBe(422)

    await c.call('PATCH', '/v1/me/settings', { autopay: false })
    await advance(c)
    const repay = await c.money('/v1/me/credit/repay', {})
    expect(repay.status).toBe(200)
    const afterRepay = repay.json.state.credit.activeDrawdown!
    expect(afterRepay.instalments[0]!.status).toBe('paid')

    const quote = afterRepay.settlement
    expect(quote.rebate).toBeGreaterThan(0)
    const settle = await c.money('/v1/me/credit/settle', {})
    expect(settle.status).toBe(200)
    expect(settle.json.state.credit.activeDrawdown).toBeNull()
    expect(settle.json.state.balances.creditOutstanding).toBe(0)
    expect(settle.json.state.balances.wallet).toBe(16000 - dd.instalments[0]!.amount - quote.payNow)
    expect((await c.money('/v1/me/credit/repay', {})).status).toBe(422) // nothing left to repay
    expect((await c.ledgerOk()).ok).toBe(true)
    expect(await globalPostingSum()).toBe(0)
  })

  it('a missed instalment lowers the Trust Score and blocks new credit until paid', async () => {
    const c = await creditReady()
    await c.call('POST', '/v1/me/credit/apply', {})
    await c.money('/v1/me/credit/draw', { amount: 5000, term: 3 })
    await c.call('PATCH', '/v1/me/settings', { autopay: false })
    // Instalment 1 is due in month 1; it is closed out (paid or missed) when month 1 ends.
    const due = await advance(c)
    expect(due.json.state.credit.activeDrawdown.instalments[0].status).toBe('upcoming')
    const before = due.json.state.trust.score
    const adv = await advance(c)
    expect(adv.status).toBe(200)
    expect(adv.json.result.instalmentsMissed).toBe(1)
    const s = adv.json.state
    expect(s.credit.activeDrawdown.instalments[0].status).toBe('missed')
    // Account age adds points each month; the missed instalment must outweigh it.
    expect(s.trust.score).toBeLessThan(before)
    expect(s.trust.tips.join(' ')).toMatch(/missed instalment/)

    const reapply = await c.call('POST', '/v1/me/credit/apply', {})
    expect(reapply.status).toBe(422) // no re-application while a drawdown is active
    expect(reapply.json.error.code).toBe('invalid_state')

    const pay = await c.money('/v1/me/credit/repay', {})
    expect(pay.json.state.credit.activeDrawdown!.instalments[0]!.status).toBe('paid_late')
    expect(pay.json.state.trust.score).toBeGreaterThan(s.trust.score)
  })

  it('autopay pays due instalments when affordable and the drawdown completes', async () => {
    const c = await creditReady()
    await c.call('POST', '/v1/me/credit/apply', {})
    await c.money('/v1/me/credit/draw', { amount: 3000, term: 3 })
    await c.call('PATCH', '/v1/me/settings', { autopay: true })
    await advance(c) // into month 1, when the first instalment falls due
    for (let i = 0; i < 3; i++) {
      const r = await advance(c)
      expect(r.json.result.instalmentsAutopaid).toBe(1)
    }
    const s = await c.state()
    expect(s.credit.activeDrawdown).toBeNull()
    expect(s.credit.pastDrawdowns[0]!.status).toBe('repaid')
    expect(s.balances.creditOutstanding).toBe(0)
  })

  it('autopay marks an instalment missed rather than overdrawing the wallet', async () => {
    const c = await creditReady()
    await c.call('POST', '/v1/me/credit/apply', {})
    await c.money('/v1/me/credit/draw', { amount: 5000, term: 3 })
    await c.call('PATCH', '/v1/me/settings', { autopay: true })
    const all = (await c.state()).balances.wallet
    await c.money('/v1/me/wallet/withdrawals', { amount: all, currency: 'GBP' })
    await advance(c)
    const r = await advance(c)
    expect(r.json.result.instalmentsMissed).toBe(1)
    expect(r.json.state.balances.wallet).toBe(0)
  })
})

describe('P2P investing', () => {
  it('invests from £1, validates amounts, and pays back principal plus interest', async () => {
    const c = new Client()
    await c.onboard()
    const opps = (await c.call('GET', '/v1/me/opportunities')).json.opportunities
    const opp = opps.find((o: any) => o.status === 'open' && o.band === 'A') ?? opps[0]
    expect((await c.money('/v1/me/investments', { opportunityId: opp.id, amount: 99, currency: 'GBP' })).status).toBe(422)
    expect((await c.money('/v1/me/investments', { opportunityId: 'opp_missing', amount: 100, currency: 'GBP' })).status).toBe(404)
    expect((await c.money('/v1/me/investments', { opportunityId: opp.id, amount: 10001, currency: 'GBP' })).status).toBe(422)

    const inv = await c.money('/v1/me/investments', { opportunityId: opp.id, amount: 6000, currency: 'GBP' })
    expect([200, 201]).toContain(inv.status)
    const s = inv.json.state
    expect(s.balances.wallet).toBe(4000)
    expect(s.balances.invested).toBe(6000)
    const mine = s.portfolio.investments.find((i: any) => i.opportunityId === opp.id)!
    expect(mine.projectedInterest).toBeGreaterThan(0)

    let late = 0
    for (let m = 0; m < opp.term + 12; m++) {
      const r = await advance(c)
      late += r.json.result.lateInvestments
    }
    const end = await c.state()
    const done = end.portfolio.investments.find((i: any) => i.id === mine.id)!
    expect(done.status).toBe('completed')
    expect(done.principalReturned).toBe(6000)
    expect(done.interestEarned).toBe(mine.projectedInterest)
    expect(end.balances.invested).toBe(0)
    expect(end.balances.wallet).toBe(10000 + mine.projectedInterest)
    expect(late).toBeGreaterThanOrEqual(0)
    expect((await c.ledgerOk()).ok).toBe(true)
  })

  it('an opportunity can never be overfunded, even by concurrent investors', async () => {
    const a = new Client()
    const b = new Client()
    await a.onboard()
    await b.onboard()
    const opp = (await a.call('GET', '/v1/me/opportunities')).json.opportunities.find((o: any) => o.status === 'open')
    await env.DB.prepare('UPDATE opportunities SET raised = target - 500 WHERE id = ?').bind(opp.id).run()
    const [ra, rb] = await Promise.all([
      a.money('/v1/me/investments', { opportunityId: opp.id, amount: 500, currency: 'GBP' }),
      b.money('/v1/me/investments', { opportunityId: opp.id, amount: 500, currency: 'GBP' }),
    ])
    const ok = [ra, rb].filter((r) => r.status === 200 || r.status === 201)
    expect(ok).toHaveLength(1)
    const row = await env.DB.prepare('SELECT raised, target, status FROM opportunities WHERE id = ?').bind(opp.id).first<any>()
    expect(row.raised).toBe(row.target)
    expect(row.status).toBe('funded')
    // A fresh round of the same opportunity is listed.
    const after = (await a.call('GET', '/v1/me/opportunities')).json.opportunities
    expect(after.some((o: any) => o.title === opp.title && o.round === opp.round + 1 && o.status === 'open')).toBe(true)
  })
})

describe('account management', () => {
  it('reset demo returns to a fresh £100 state with a clean ledger', async () => {
    const c = await creditReady()
    await c.call('POST', '/v1/me/credit/apply', {})
    await c.money('/v1/me/credit/draw', { amount: 5000, term: 3 })
    await advance(c)
    expect((await c.call('POST', '/v1/me/account/reset', { confirm: 'nope' })).status).toBe(400)
    const r = await c.call('POST', '/v1/me/account/reset', { confirm: 'RESET' })
    expect(r.status).toBe(200)
    const s = r.json.state
    expect(s.balances).toMatchObject({ wallet: 10000, invested: 0, creditOutstanding: 0 })
    expect(s.sim.month).toBe(0)
    expect(s.credit.status).toBe('none')
    expect((await c.ledgerOk()).ok).toBe(true)
    expect(await globalPostingSum()).toBe(0)
  })

  it('export returns my data; delete needs the password and anonymises the account', async () => {
    const c = new Client()
    await c.onboard()
    const { email } = await (async () => {
      const row = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(c.userId).first<{ email: string }>()
      return row!
    })()
    const exp = await c.call('GET', '/v1/me/account/export')
    expect(exp.status).toBe(200)
    expect(JSON.stringify(exp.json)).toContain(email)
    expect((await c.call('POST', '/v1/me/account/delete', { password: 'wrong password!!', confirm: 'DELETE' })).status).toBe(401)
    const del = await c.call('POST', '/v1/me/account/delete', { password: 'correct horse battery', confirm: 'DELETE' })
    expect(del.status).toBe(200)
    expect((await c.call('GET', '/v1/me/state')).status).toBe(401)
    const row = await env.DB.prepare('SELECT email, status FROM users WHERE id = ?').bind(c.userId).first<any>()
    expect(row.email).toMatch(/@invalid\.kalo$/)
    expect(await globalPostingSum()).toBe(0)
  })
})
