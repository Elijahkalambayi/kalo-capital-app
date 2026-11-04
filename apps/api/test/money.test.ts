import { describe, expect, it } from 'vitest'
import { Client, globalPostingSum, uniq } from './helpers'

describe('wallet: deposits and withdrawals', () => {
  it('deposits and withdraws test money with validation and limits', async () => {
    const c = new Client()
    await c.onboard()
    let r = await c.money('/v1/me/wallet/deposits', { amount: 2500, currency: 'GBP' })
    expect(r.status).toBe(200)
    expect(r.json.result).toMatchObject({ payment: { status: 'settled', amount: 2500 } })
    expect(r.json.state.balances.wallet).toBe(12500)

    r = await c.money('/v1/me/wallet/deposits', { amount: 50, currency: 'GBP' })
    expect(r.status).toBe(422)
    expect(r.json.error.code).toBe('limit_exceeded')
    r = await c.money('/v1/me/wallet/deposits', { amount: 12.5, currency: 'GBP' })
    expect(r.status).toBe(400)
    expect(r.json.error.code).toBe('validation_failed')
    r = await c.money('/v1/me/wallet/deposits', { amount: -100, currency: 'GBP' })
    expect(r.status).toBe(400)
    r = await c.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'USD' })
    expect(r.status).toBe(400) // USD minor units are supported by the ledger but not enabled for this account

    r = await c.money('/v1/me/wallet/withdrawals', { amount: 12501, currency: 'GBP' })
    expect(r.status).toBe(422)
    expect(r.json.error.code).toBe('insufficient_funds')
    r = await c.money('/v1/me/wallet/withdrawals', { amount: 12500, currency: 'GBP' })
    expect(r.json.result.payment.status).toBe('settled')
    expect(r.json.state.balances.wallet).toBe(0)
  })

  it('a declined deposit (sandbox £13.13) never touches the wallet', async () => {
    const c = new Client()
    await c.onboard()
    const r = await c.money('/v1/me/wallet/deposits', { amount: 1313, currency: 'GBP' })
    expect(r.status).toBe(200)
    expect(r.json.result.payment.status).toBe('failed')
    expect(r.json.state.balances.wallet).toBe(10000)
  })

  it('refuses money movement before onboarding and without auth', async () => {
    const c = new Client()
    await c.signup()
    expect((await c.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' })).status).toBe(422)
    c.token = ''
    expect((await c.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' })).status).toBe(401)
  })
})

describe('idempotency', () => {
  it('requires a key on money endpoints', async () => {
    const c = new Client()
    await c.onboard()
    const r = await c.call('POST', '/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' })
    expect(r.status).toBe(428)
    expect(r.json.error.code).toBe('idempotency_key_required')
    const bad = await c.call('POST', '/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' }, { key: 'x' })
    expect(bad.status).toBe(400)
  })

  it('replays the same request without repeating the effect', async () => {
    const c = new Client()
    await c.onboard()
    const key = uniq('dep')
    const first = await c.money('/v1/me/wallet/deposits', { amount: 4000, currency: 'GBP' }, key)
    const second = await c.money('/v1/me/wallet/deposits', { currency: 'GBP', amount: 4000 }, key) // key order irrelevant
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(second.headers.get('Idempotent-Replayed')).toBe('true')
    expect(second.json.result.payment.id).toBe(first.json.result.payment.id)
    expect(second.json.state.balances.wallet).toBe(14000)
  })

  it('rejects reuse of a key for a different request', async () => {
    const c = new Client()
    await c.onboard()
    const key = uniq('dep')
    await c.money('/v1/me/wallet/deposits', { amount: 4000, currency: 'GBP' }, key)
    const r = await c.money('/v1/me/wallet/deposits', { amount: 4001, currency: 'GBP' }, key)
    expect(r.status).toBe(422)
    expect(r.json.error.code).toBe('idempotency_key_reused')
    const other = await c.money('/v1/me/wallet/withdrawals', { amount: 4000, currency: 'GBP' }, key)
    expect(other.status).toBe(422)
  })

  it('keys are scoped per person', async () => {
    const a = new Client()
    const b = new Client()
    await a.onboard()
    await b.onboard()
    const key = uniq('shared')
    expect((await a.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' }, key)).status).toBe(200)
    const rb = await b.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' }, key)
    expect(rb.status).toBe(200)
    expect(rb.headers.get('Idempotent-Replayed')).toBeNull()
  })

  it('concurrent retries of the same request produce exactly one effect', async () => {
    const c = new Client()
    await c.onboard()
    const key = uniq('race')
    const results = await Promise.all(Array.from({ length: 8 }, () => c.money('/v1/me/wallet/deposits', { amount: 1500, currency: 'GBP' }, key)))
    expect(results.every((r) => r.status === 200)).toBe(true)
    expect(new Set(results.map((r) => r.json.result.payment.id)).size).toBe(1)
    expect((await c.state()).balances.wallet).toBe(11500)
  })
})

describe('concurrency: no double spend', () => {
  it('parallel withdrawals can never overdraw the wallet', async () => {
    const c = new Client()
    await c.onboard() // £100
    const results = await Promise.all(Array.from({ length: 10 }, () => c.money('/v1/me/wallet/withdrawals', { amount: 3000, currency: 'GBP' })))
    const ok = results.filter((r) => r.status === 200)
    const refused = results.filter((r) => r.status !== 200)
    expect(ok.length).toBe(3) // 3 x £30 = £90 <= £100
    for (const r of refused) expect(['insufficient_funds', 'conflict']).toContain(r.json.error.code)
    const s = await c.state()
    expect(s.balances.wallet).toBe(1000)
    expect((await c.ledgerOk()).ok).toBe(true)
  })

  it('parallel investments and withdrawals share one balance', async () => {
    const c = new Client()
    await c.onboard()
    const opps = (await c.call('GET', '/v1/me/opportunities')).json.opportunities.filter((o: any) => o.status === 'open')
    const ops = Array.from({ length: 12 }, (_, i) =>
      i % 2 === 0
        ? c.money('/v1/me/investments', { opportunityId: opps[i % opps.length].id, amount: 2000, currency: 'GBP' })
        : c.money('/v1/me/wallet/withdrawals', { amount: 2000, currency: 'GBP' }),
    )
    const results = await Promise.all(ops)
    const succeeded = results.filter((r) => r.status === 200 || r.status === 201).length
    expect(succeeded).toBe(5) // 5 x £20 = £100
    const s = await c.state()
    expect(s.balances.wallet).toBe(0)
    expect(s.balances.wallet).toBeGreaterThanOrEqual(0)
    expect((await c.ledgerOk()).ok).toBe(true)
    expect(await globalPostingSum()).toBe(0)
  })
})
