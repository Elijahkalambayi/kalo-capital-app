import { describe, expect, it } from 'vitest'
import { Client, globalPostingSum, uniq } from './helpers'

describe('partner marketplace', () => {
  it('lists demo partners, takes a pay-in from the wallet, and records activity and holdings', async () => {
    const c = new Client()
    await c.onboard()
    const list = await c.call('GET', '/v1/me/marketplace')
    expect(list.status).toBe(200)
    expect(list.json.products.length).toBeGreaterThanOrEqual(4)
    const names = list.json.products.map((p: { partnerName: string }) => p.partnerName).join(' ')
    expect(names).toMatch(/Demo Invest Co/)
    expect(names).not.toMatch(/Aviva|Vanguard|FCA|SEC|FINRA/)
    const invest = list.json.products.find((p: { id: string }) => p.id === 'prd_demo_starter')
    expect(invest.disclaimers.join(' ')).toMatch(/Capital at risk/)
    expect(invest.disclaimers.join(' ')).toMatch(/Kalo doesn't recommend products/)
    const cover = list.json.products.find((p: { id: string }) => p.id === 'prd_demo_phone')
    expect(cover.disclaimers.join(' ')).toMatch(/provided by the partner, not by Kalo/)
    expect(JSON.stringify(list.json)).not.toMatch(/availableLiquidity|pot size/i)

    const before = await c.state()
    const pay = await c.money('/v1/me/marketplace/pay', { productId: 'prd_demo_starter', amount: 1500, currency: 'GBP' })
    expect(pay.status).toBe(201)
    expect(pay.json.state.balances.wallet).toBe(before.balances.wallet - 1500)
    expect(pay.json.state.marketplace.paidIn).toBe(1500)
    expect(pay.json.state.marketplace.holdings[0]).toMatchObject({ productId: 'prd_demo_starter', amountPaid: 1500 })
    expect(pay.json.state.recentActivity[0]?.kind).toBe('marketplace_payin')
    expect((await c.ledgerOk()).ok).toBe(true)
    expect(await globalPostingSum()).toBe(0)
  })

  it('takes the listed fee, refuses amounts below the minimum, and replays the same idempotency key', async () => {
    const c = new Client()
    await c.onboard()
    expect((await c.money('/v1/me/marketplace/pay', { productId: 'prd_demo_rainy', amount: 100, currency: 'GBP' })).status).toBe(422)
    const key = uniq('idem')
    const first = await c.money('/v1/me/marketplace/pay', { productId: 'prd_demo_rainy', amount: 2000, currency: 'GBP' }, key)
    expect(first.status).toBe(201)
    expect(first.json.result.fee).toBe(10)
    expect(first.json.result.net).toBe(1990)
    const replay = await c.money('/v1/me/marketplace/pay', { productId: 'prd_demo_rainy', amount: 2000, currency: 'GBP' }, key)
    expect(replay.status).toBe(201)
    expect(replay.headers.get('Idempotent-Replayed')).toBe('true')
    expect(replay.json.state.marketplace.paidIn).toBe(2000)
    const mismatch = await c.money('/v1/me/marketplace/pay', { productId: 'prd_demo_rainy', amount: 2500, currency: 'GBP' }, key)
    expect(mismatch.status).toBe(422)
  })

  it('lets a demo partner unlock with a code and edit its own listing', async () => {
    const c = new Client()
    await c.onboard()
    expect((await c.call('POST', '/v1/me/partner/unlock', { code: 'WRONG-CODE' })).status).toBe(403)
    const unlock = await c.call('POST', '/v1/me/partner/unlock', { code: 'DEMO-INVEST' })
    expect(unlock.status).toBe(200)
    expect(unlock.json.partner.name).toBe('Demo Invest Co')

    const created = await c.call(
      'POST',
      '/v1/me/partner/listings',
      {
        name: 'Demo Extra Pot',
        description: 'Another made-up fund so a partner can try the editor.',
        category: 'investment',
        minAmount: 200,
        feeBps: 0,
        feeFlat: 0,
        costLabel: 'From £2.00 · no fee',
        keyTerms: ['Demo listing only.', 'Capital at risk.'],
        badge: 'Partner',
        illustrativeNote: 'Illustrative only. Not a promise of returns.',
        status: 'published',
      },
      { headers: { 'X-Partner-Code': 'DEMO-INVEST' } },
    )
    expect(created.status).toBe(201)
    const productId = created.json.result.productId as string

    const patched = await c.call(
      'PATCH',
      `/v1/me/partner/listings/${productId}`,
      { description: 'Updated made-up fund copy for the demo marketplace.' },
      { headers: { 'X-Partner-Code': 'DEMO-INVEST' } },
    )
    expect(patched.status).toBe(200)

    const stolen = await c.call('PATCH', `/v1/me/partner/listings/${productId}`, { name: 'Demo Stolen Fund' }, { headers: { 'X-Partner-Code': 'DEMO-COVER' } })
    expect(stolen.status).toBe(404)

    const banned = await c.call(
      'POST',
      '/v1/me/partner/listings',
      {
        name: 'FCA authorised fund',
        description: 'Another made-up fund so a partner can try the editor.',
        category: 'investment',
        minAmount: 200,
        feeBps: 0,
        feeFlat: 0,
        costLabel: 'From £2.00 · no fee',
        keyTerms: ['Demo listing only.'],
        badge: 'Partner',
        status: 'draft',
      },
      { headers: { 'X-Partner-Code': 'DEMO-INVEST' } },
    )
    expect(banned.status).toBe(400)
  })
})
