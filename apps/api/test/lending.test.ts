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

async function completeToday(c: Client) {
  const state = await c.state()
  const today = state.earnedPay.shifts.find((s) => s.dayIndex === state.earnedPay.simDay && s.status !== 'completed')
  if (!today) throw new Error('today shift missing')
  const done = await c.call('POST', '/v1/me/shifts/complete', { shiftId: today.id })
  if (done.status !== 200) throw new Error(`complete shift failed ${JSON.stringify(done.json)}`)
  return done
}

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
    const cash = await env.DB.prepare("SELECT balance FROM ledger_accounts WHERE id = 'system:kalo_pot:GBP'").first<{ balance: number }>()
    await env.DB.prepare("UPDATE ledger_accounts SET balance = 100 WHERE id = 'system:kalo_pot:GBP'").run()
    try {
      expect((await c.state()).credit.availableToDraw).toBe(5000)
      const unfunded = await c.money('/v1/me/credit/draw', { amount: 5000, term: 3 })
      expect(unfunded.status).toBe(422)
      expect(unfunded.json.error.message).toBe("We can't fund that amount right now. Try a smaller amount.")
      expect(unfunded.json.error.message).not.toMatch(/£/)
    } finally {
      await env.DB.prepare("UPDATE ledger_accounts SET balance = ? WHERE id = 'system:kalo_pot:GBP'")
        .bind(cash?.balance ?? 0)
        .run()
    }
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

describe('Kalo Pot put-in', () => {
  it('puts in from £1, rejects a short wallet, and returns principal plus an estimated fee-funded return', async () => {
    const c = new Client()
    await c.onboard()
    expect((await c.money('/v1/me/pot/top-up', { amount: 99, currency: 'GBP', mix: 'earned_core' })).status).toBe(422)
    expect((await c.money('/v1/me/pot/top-up', { amount: 10001, currency: 'GBP', mix: 'balanced' })).status).toBe(422)

    const put = await c.money('/v1/me/pot/top-up', { amount: 6000, currency: 'GBP', mix: 'balanced' })
    expect(put.status).toBe(201)
    expect(put.json.result.spread.label).toMatch(/verified shift draws/)
    expect(put.json.state.balances.wallet).toBe(4000)
    expect(put.json.state.balances.invested).toBe(6000)
    const mine = put.json.state.portfolio.investments[0]!
    expect(mine.title).toMatch(/Kalo Pot/)
    expect(mine.projectedInterest).toBeGreaterThan(0)

    for (let m = 0; m < mine.term + 12; m++) await advance(c)
    const end = await c.state()
    const done = end.portfolio.investments.find((i: any) => i.id === mine.id)!
    expect(done.status).toBe('completed')
    expect(done.principalReturned).toBe(6000)
    expect(end.balances.invested).toBe(0)
    expect(end.balances.wallet).toBeGreaterThan(10000)
    expect((await c.ledgerOk()).ok).toBe(true)
  })

  it('concurrent put-ins cannot overdraw one wallet', async () => {
    const c = new Client()
    await c.onboard()
    const results = await Promise.all(Array.from({ length: 8 }, () => c.money('/v1/me/pot/top-up', { amount: 2000, currency: 'GBP', mix: 'balanced' })))
    const ok = results.filter((r) => r.status === 201)
    expect(ok.length).toBe(5)
    expect((await c.state()).balances.wallet).toBe(0)
    expect((await c.ledgerOk()).ok).toBe(true)
  })
})

const PII = ['Rise & Crumb', 'Hillside', 'Pedal Parcel', 'Fade Lab', 'Jollof', 'Northside', 'Peckham', 'borrower":']

function assertNoLenderPii(payload: unknown, extra: string[] = []) {
  const json = JSON.stringify(payload)
  for (const needle of [...PII, ...extra]) expect(json).not.toContain(needle)
  expect(json).not.toMatch(/"borrower"/)
  expect(json).not.toMatch(/"location"/)
}

describe('blindfolded pot, anonymity and earned pay', () => {
  it('never exposes borrower PII on lender-facing state or loan listings', async () => {
    const c = new Client()
    await c.onboard('Ada Lovelace')
    const opps = await c.call('GET', '/v1/me/opportunities')
    expect(opps.status).toBe(200)
    expect(opps.json.opportunities).toEqual([])
    assertNoLenderPii(opps.json, ['Ada Lovelace'])
    const state = await c.call('GET', '/v1/me/state')
    assertNoLenderPii({ pot: state.json.pot, portfolio: state.json.portfolio, opportunities: opps.json })
    expect(state.json.pot.instantMatch).toBe(true)
    expect(state.json.pot).not.toHaveProperty('availableLiquidity')
    expect(state.json.pot).not.toHaveProperty('totalLiquidity')
    expect(state.json.pot).not.toHaveProperty('utilised')
    expect(state.json.pot).not.toHaveProperty('utilisationBps')
    expect(state.json.pot).not.toHaveProperty('seedLiquidity')
    expect(JSON.stringify(state.json.pot)).not.toMatch(/2500000|25_000/)
  })

  it('keeps personal draw amounts visible when the pot cannot fund them', async () => {
    const creditUser = await creditReady()
    await creditUser.call('POST', '/v1/me/credit/apply', {})
    const earnedUser = new Client()
    await earnedUser.onboard()
    await earnedUser.call('POST', '/v1/me/work/link', { connector: 'adp', consent: true })
    await completeToday(earnedUser)

    const cash = await env.DB.prepare("SELECT balance FROM ledger_accounts WHERE id = 'system:kalo_pot:GBP'").first<{ balance: number }>()
    await env.DB.prepare("UPDATE ledger_accounts SET balance = 100 WHERE id = 'system:kalo_pot:GBP'").run()
    try {
      const creditState = await creditUser.state()
      expect(creditState.credit.limit).toBe(5000)
      expect(creditState.credit.availableToDraw).toBe(5000)
      const creditDraw = await creditUser.money('/v1/me/credit/draw', { amount: 5000, term: 3 })
      expect(creditDraw.status).toBe(422)
      expect(creditDraw.json.error.message).toBe("We can't fund that amount right now. Try a smaller amount.")

      const earnedState = await earnedUser.state()
      expect(earnedState.earnedPay.availableNow).toBe(earnedState.earnedPay.capAmount)
      expect(earnedState.earnedPay.availableNow).toBeGreaterThan(100)
      const earnedDraw = await earnedUser.money('/v1/me/earned/draw', { amount: earnedState.earnedPay.availableNow, currency: 'GBP' })
      expect(earnedDraw.status).toBe(422)
      expect(earnedDraw.json.error.message).toBe("We can't fund that amount right now. Try a smaller amount.")
      expect(earnedDraw.json.error.message).not.toMatch(/£/)
    } finally {
      await env.DB.prepare("UPDATE ledger_accounts SET balance = ? WHERE id = 'system:kalo_pot:GBP'")
        .bind(cash?.balance ?? 0)
        .run()
    }
  })

  it('tops up the pot, auto-matches anonymously, and lets a borrower draw instantly', async () => {
    const lender = new Client()
    await lender.onboard()
    const top = await lender.money('/v1/me/pot/top-up', { amount: 5000, currency: 'GBP', mix: 'balanced' })
    expect(top.status).toBe(201)
    expect(top.json.result.spread.drawCount).toBe(10)
    expect(top.json.result.spread.label).toMatch(/verified shift draws/)
    assertNoLenderPii({ spread: top.json.result.spread, portfolio: top.json.state.portfolio, pot: top.json.state.pot })
    expect(JSON.stringify(top.json.result)).not.toMatch(/Loan #/)
    expect(top.json.state.balances.invested).toBe(5000)
    expect(top.json.state.pot.myContribution).toBe(5000)

    const borrower = new Client()
    await borrower.onboard()
    expect((await borrower.call('POST', '/v1/me/work/link', { connector: 'adp', consent: true })).status).toBe(200)
    await completeToday(borrower)
    const draw = await borrower.money('/v1/me/earned/draw', { amount: 5000, currency: 'GBP' })
    expect(draw.status).toBe(201)
    expect(draw.json.result.fee).toBe(100)
    expect(draw.json.state.balances.wallet).toBe(10000 + 5000)
    expect(draw.json.state.pot).not.toHaveProperty('availableLiquidity')
    expect(draw.json.message).toMatch(/Kalo Pot|payday|access fee|fee/)
    expect((await lender.call('GET', '/v1/me/state')).json.balances.invested).toBe(5000)
  })

  it('links demo work, draws earned pay, and deducts it on payday', async () => {
    const c = new Client()
    await c.onboard()
    expect((await c.call('POST', '/v1/me/work/link', { connector: 'gusto', consent: true })).status).toBe(200)
    const linked = await c.call('GET', '/v1/me/state')
    expect(linked.json.earnedPay.linked).toBe(true)
    expect(linked.json.earnedPay.availableNow).toBe(0)
    expect(linked.json.earnedPay.unlockHint).toMatch(/finish/)
    // Shift ids are hex, so a case-insensitive "Ada" match would flake on ids such as "...ada...".
    expect(JSON.stringify(linked.json.earnedPay)).not.toMatch(/Ada|employer name/)
    await completeToday(c)
    const unlocked = await c.call('GET', '/v1/me/state')
    expect(unlocked.json.earnedPay.availableNow).toBeGreaterThan(0)
    const draw = await c.money('/v1/me/earned/draw', { amount: 2500, currency: 'GBP' })
    expect(draw.status).toBe(201)
    expect(draw.json.state.earnedPay.drawn).toBe(2500)
    expect(draw.json.result.fee).toBe(50)
    expect(draw.json.state.earnedPay.feesOwed).toBe(50)
    expect(draw.json.state.earnedPay.paydayDeduction).toBe(2550)
    expect(draw.json.state.earnedPay.paydayRemaining).toBe(draw.json.state.earnedPay.expectedPay - 2550)
    expect(draw.json.state.balances.wallet).toBe(10000 + 2500)
    const payday = await c.call('POST', '/v1/me/simulation/advance-month', {})
    expect(payday.json.state.earnedPay.drawn).toBe(0)
    expect(payday.json.state.earnedPay.feesOwed).toBe(0)
    expect(payday.json.state.earnedPay.paydayRemaining).toBe(payday.json.state.earnedPay.expectedPay)
    expect(payday.json.state.earnedPay.availableNow).toBe(0)
    expect((await c.ledgerOk()).ok).toBe(true)
  })

  it('rejects a draw when no shift is completed in the selected window', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'adp', consent: true })
    const locked = await c.state()
    expect(locked.earnedPay.completedShifts).toBe(0)
    expect(locked.earnedPay.verifiedEarnings).toBe(0)
    expect(locked.earnedPay.availableNow).toBe(0)
    const draw = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
    expect(draw.status).toBe(422)
    expect(draw.json.error.message).toMatch(/finish/)
  })

  it('unlocks available pay as soon as a shift is completed', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'sage', consent: true })
    expect((await c.state()).earnedPay.availableNow).toBe(0)
    await completeToday(c)
    const unlocked = await c.state()
    expect(unlocked.earnedPay.completedShifts).toBe(1)
    expect(unlocked.earnedPay.verifiedEarnings).toBeGreaterThan(0)
    expect(unlocked.earnedPay.availableNow).toBe(unlocked.earnedPay.capAmount)
    const draw = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
    expect(draw.status).toBe(201)
    const preview = await c.call('POST', '/v1/me/shifts/preview-empty', {})
    expect(preview.status).toBe(200)
    expect(preview.json.state.earnedPay.availableNow).toBe(0)
    expect(preview.json.state.earnedPay.verifiedEarnings).toBe(0)
    const blocked = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
    expect(blocked.status).toBe(422)
  })

  it('enforces 25%, 50% and 75% caps across Day, Week and Month', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'workday', consent: true })
    await completeToday(c)
    for (const window of ['day', 'week', 'month'] as const) {
      for (const capPercent of [25, 50, 75] as const) {
        const prefs = await c.call('POST', '/v1/me/earned/prefs', { capPercent, window })
        expect(prefs.status).toBe(200)
        const state = await c.state()
        const view = state.earnedPay.windows.find((w) => w.window === window)!
        expect(state.earnedPay.optionalCapPercent).toBe(capPercent)
        expect(state.earnedPay.capPercent).toBe(capPercent)
        expect(state.earnedPay.window).toBe(window)
        expect(view.completedShifts).toBeGreaterThan(0)
        expect(view.available).toBeGreaterThan(0)
        expect(view.capAmount).toBe(Math.floor((view.verifiedEarnings * capPercent) / 100))
        expect(state.earnedPay.availableNow).toBe(view.available)
        const over = await c.money('/v1/me/earned/draw', { amount: view.available + 1, currency: 'GBP' })
        expect(over.status).toBe(422)
      }
    }
  })

  it('charges the Kalo Pot member rate while the user has money in the pot', async () => {
    const c = new Client()
    await c.onboard()
    const top = await c.money('/v1/me/pot/top-up', { amount: 100, currency: 'GBP', mix: 'earned_core' })
    expect(top.status).toBe(201)
    expect(top.json.state.balances.invested).toBeGreaterThan(0)
    await c.call('POST', '/v1/me/work/link', { connector: 'adp', consent: true })
    await completeToday(c)
    const state = await c.state()
    expect(state.earnedPay.feeTier).toBe('pot_member')
    expect(state.earnedPay.feeLabel).toMatch(/1% \(max £1\)/)
    const draw = await c.money('/v1/me/earned/draw', { amount: 1500, currency: 'GBP' })
    expect(draw.status).toBe(201)
    expect(draw.json.result.fee).toBe(15)
  })

  it('drops to 1.5% after 3 Anytime Pay takes are paid back on payday, then to 1% if both apply', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'gusto', consent: true })
    await c.call('POST', '/v1/me/earned/prefs', { capPercent: 75, window: 'month' })
    await completeToday(c)
    for (let i = 0; i < 3; i++) {
      const draw = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
      expect(draw.status).toBe(201)
      expect(draw.json.result.fee).toBe(10)
    }
    const payday = await advance(c)
    expect(payday.status).toBe(200)
    expect(payday.json.state.earnedPay.settledDrawCount).toBe(3)
    expect(payday.json.state.earnedPay.feeTier).toBe('regular')
    await completeToday(c)
    const regular = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
    expect(regular.status).toBe(201)
    expect(regular.json.result.fee).toBe(7)
    const top = await c.money('/v1/me/pot/top-up', { amount: 100, currency: 'GBP', mix: 'earned_core' })
    expect(top.status).toBe(201)
    expect(top.json.state.earnedPay.feeTier).toBe('pot_member')
    const member = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
    expect(member.status).toBe(201)
    expect(member.json.result.fee).toBe(5)
  })

  it('charges pennies on a small pull and never more than £2 on a larger pull', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'adp', consent: true })
    await completeToday(c)
    await c.call('POST', '/v1/me/earned/prefs', { capPercent: 75, window: 'month' })
    const small = await c.money('/v1/me/earned/draw', { amount: 500, currency: 'GBP' })
    expect(small.status).toBe(201)
    expect(small.json.result.fee).toBe(10)
    const large = await c.money('/v1/me/earned/draw', { amount: 10000, currency: 'GBP' })
    expect(large.status).toBe(201)
    expect(large.json.result.fee).toBe(200)
  })

  it('excludes tips and bonuses from instant Anytime Pay', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'sage', consent: true })
    await completeToday(c)
    const state = await c.state()
    expect(state.earnedPay.excludedTips + state.earnedPay.excludedBonuses).toBeGreaterThan(0)
    const today = state.earnedPay.shifts.find((s) => s.dayIndex === state.earnedPay.simDay)!
    expect(today.tipsAmount).toBeGreaterThan(0)
    expect(state.earnedPay.verifiedEarnings).toBe(today.earnedAmount)
    expect(state.earnedPay.verifiedEarnings).not.toBe(today.earnedAmount + today.tipsAmount)
  })

  it('keeps a 50% hard cap at or below the annual living-wage line', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'adp', consent: true })
    await completeToday(c)
    const low = await c.call('POST', '/v1/me/work/demo-rate', { hourlyRate: 1100 })
    expect(low.status).toBe(200)
    const state = await c.state()
    expect(state.earnedPay.belowLivingWage).toBe(true)
    expect(state.earnedPay.mandatoryCapPercent).toBe(50)
    expect(state.earnedPay.recommendFifty).toBe(false)
    const blocked = await c.call('POST', '/v1/me/earned/prefs', { capPercent: 75, window: 'day' })
    expect(blocked.status).toBe(422)
    const ok = await c.call('POST', '/v1/me/earned/prefs', { capPercent: 25, window: 'day' })
    expect(ok.status).toBe(200)
    const after = await c.state()
    expect(after.earnedPay.optionalCapPercent).toBe(25)
    expect(after.earnedPay.capPercent).toBe(25)
    expect(after.earnedPay.capAmount).toBe(Math.floor(after.earnedPay.verifiedEarnings * 0.25))
  })

  it('allows up to 75% above the annual threshold and still recommends 50%', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/link', { connector: 'workday', consent: true })
    await completeToday(c)
    const high = await c.call('POST', '/v1/me/work/demo-rate', { hourlyRate: 1350 })
    expect(high.status).toBe(200)
    const state = await c.state()
    expect(state.earnedPay.belowLivingWage).toBe(false)
    expect(state.earnedPay.mandatoryCapPercent).toBe(75)
    expect(state.earnedPay.recommendFifty).toBe(true)
    const prefs = await c.call('POST', '/v1/me/earned/prefs', { capPercent: 75, window: 'day' })
    expect(prefs.status).toBe(200)
    const after = await c.state()
    expect(after.earnedPay.capPercent).toBe(75)
    expect(after.earnedPay.capAmount).toBe(Math.floor(after.earnedPay.verifiedEarnings * 0.75))
    const stricter = await c.call('POST', '/v1/me/earned/prefs', { capPercent: 50, window: 'day' })
    expect(stricter.status).toBe(200)
    const capped = await c.state()
    expect(capped.earnedPay.optionalCapPercent).toBe(50)
    expect(capped.earnedPay.capPercent).toBe(50)
  })

  it('saves more than one role and never uses Invest', async () => {
    const c = new Client()
    await c.signup()
    expect((await c.state()).user.roles).toEqual([])
    await c.call('POST', '/v1/me/onboarding/identity-check', { legalName: 'Ada Lovelace', consent: true })
    const done = await c.call('POST', '/v1/me/onboarding/complete', {
      name: 'Ada',
      roles: ['borrower', 'lender', 'credit_builder'],
      risk: 'balanced',
    })
    expect(done.status).toBe(200)
    const state = await c.state()
    expect(state.user.roles).toEqual(['borrower', 'lender', 'credit_builder'])
    expect(JSON.stringify(state.user)).not.toMatch(/"invest"/)
    const patched = await c.call('PATCH', '/v1/me/profile', { roles: ['lender'] })
    expect(patched.status).toBe(200)
    expect(patched.json.state.user.roles).toEqual(['lender'])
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
