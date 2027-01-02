import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { FamilyDTO } from '@kalo/shared'
import { Client, globalPostingSum } from './helpers'

async function adult(name: string, email?: string) {
  const c = new Client()
  if (email) {
    await c.signup(email)
    await c.call('POST', '/v1/me/onboarding/identity-check', { legalName: name, consent: true })
    await c.call('POST', '/v1/me/onboarding/complete', { name, roles: ['borrower'], risk: 'balanced' })
  } else {
    await c.signup()
    await c.call('POST', '/v1/me/onboarding/identity-check', { legalName: name, consent: true })
    await c.call('POST', '/v1/me/onboarding/complete', { name, roles: ['borrower'], risk: 'balanced' })
  }
  return c
}

const fam = (c: Client) => c.call<FamilyDTO>('GET', '/v1/me/family')

async function setupFamily(share = 5, limit = 2000) {
  const dad = await adult('Dad Demo')
  const kidEmail = 'sam-' + Math.random().toString(36).slice(2, 8) + '@example.test'
  const sam = await adult('Sam Adult', kidEmail)
  expect((await dad.call('POST', '/v1/me/family', { name: 'The Demo Family' })).status).toBe(201)
  const inv = await dad.call('POST', '/v1/me/family/invites', { contact: kidEmail, role: 'member' })
  expect(inv.status).toBe(201)
  const code = inv.json.result.code as string
  expect((await sam.call('POST', '/v1/me/family/invites/accept', { code })).status).toBe(200)
  expect((await dad.call('POST', '/v1/me/family/share', { sharePercent: share, paused: false })).status).toBe(200)
  const view = (await fam(dad)).json
  if (view.status !== 'earner') throw new Error('expected earner view')
  const member = view.members.find((m) => !m.isYou)!
  expect((await dad.call('POST', '/v1/me/family/members/' + member.id + '/limit', { weeklyLimit: limit })).status).toBe(200)
  return { dad, sam, memberId: member.id, code }
}

describe('Family Pot', () => {
  it('creates a pot, invites by email, and the invited adult sees and accepts the invite', async () => {
    const dad = await adult('Dad Demo')
    const email = 'jo-' + Math.random().toString(36).slice(2, 8) + '@example.test'
    const jo = await adult('Jo Adult', email)
    const created = await dad.call('POST', '/v1/me/family', { name: 'Home Pot' })
    expect(created.status).toBe(201)
    const inv = await dad.call('POST', '/v1/me/family/invites', { contact: email })
    expect(inv.status).toBe(201)
    const joView = (await fam(jo)).json
    expect(joView.status).toBe('none')
    expect(joView.pendingInvites[0]?.code).toBe(inv.json.result.code)
    expect((await jo.call('POST', '/v1/me/family/invites/accept', { code: inv.json.result.code.toLowerCase() })).status).toBe(200)
    const after = (await fam(jo)).json
    expect(after.status).toBe('member')
    // A used code cannot be reused.
    const other = await adult('Other Adult')
    expect((await other.call('POST', '/v1/me/family/invites/accept', { code: inv.json.result.code })).status).toBe(404)
  })

  it('validates the share percentage (1-50, whole numbers)', async () => {
    const dad = await adult('Dad Demo')
    await dad.call('POST', '/v1/me/family', { name: 'Home Pot' })
    for (const bad of [0, -1, 51, 2.5, '5', null]) {
      const r = await dad.call('POST', '/v1/me/family/share', { sharePercent: bad, paused: false })
      expect(r.status, String(bad)).toBe(400)
    }
    for (const ok of [1, 5, 50]) expect((await dad.call('POST', '/v1/me/family/share', { sharePercent: ok, paused: false })).status).toBe(200)
    expect((await dad.call('POST', '/v1/me/family', { name: '' })).status).toBe(400)
    expect((await dad.call('POST', '/v1/me/family/invites', { contact: 'not a contact' })).status).toBe(400)
  })

  it('pays the share of a finished shift into the pot and tells the member what they can use', async () => {
    const { dad, sam } = await setupFamily(5, 2000)
    const before = await dad.state()
    const sim = await dad.call('POST', '/v1/me/family/simulate-shift', {})
    expect(sim.status).toBe(200)
    const earned = sim.json.result.earnedAmount as number
    expect(sim.json.result.familyShare).toBe(Math.floor(earned * 0.05))
    const d = (await fam(dad)).json
    if (d.status !== 'earner') throw new Error('earner')
    expect(d.pot.balance).toBe(Math.floor(earned * 0.05))
    const m = (await fam(sam)).json
    if (m.status !== 'member') throw new Error('member')
    expect(m.availableToYou).toBe(Math.floor(earned * 0.05))
    expect(m.notices[0]?.message).toBe('£' + (Math.floor(earned * 0.05) / 100).toFixed(2) + ' is ready to use on your Kalo card')
    // The earner's own available pay drops by the shared amount.
    const after = await dad.state()
    expect(after.earnedPay.availableNow).toBeLessThan(after.earnedPay.capAmount - Math.floor(earned * 0.05) + 1)
    expect(after.earnedPay.paydayDeduction).toBe(before.earnedPay.paydayDeduction + Math.floor(earned * 0.05))
    expect(await globalPostingSum()).toBe(0)
    expect((await dad.ledgerOk()).ok).toBe(true)
  })

  it('shares nothing while paused, including when a shift is finished the normal way', async () => {
    const { dad, sam } = await setupFamily(10, 5000)
    await dad.call('POST', '/v1/me/family/share', { sharePercent: 10, paused: true })
    await dad.call('POST', '/v1/me/work/link', { connector: 'open_banking', consent: true })
    const s = await dad.state()
    const today = s.earnedPay.shifts.find((x) => x.status !== 'completed')!
    expect((await dad.call('POST', '/v1/me/shifts/complete', { shiftId: today.id })).status).toBe(200)
    let d = (await fam(dad)).json
    if (d.status !== 'earner') throw new Error('earner')
    expect(d.pot.balance).toBe(0)
    await dad.call('POST', '/v1/me/family/share', { sharePercent: 10, paused: false })
    const sim = await dad.call('POST', '/v1/me/family/simulate-shift', {})
    expect(sim.json.result.familyShare).toBeGreaterThan(0)
    d = (await fam(dad)).json
    if (d.status !== 'earner') throw new Error('earner')
    expect(d.pot.balance).toBe(sim.json.result.familyShare)
    expect((await fam(sam)).json.status).toBe('member')
  })

  it('enforces the weekly limit and the pot balance on member spends', async () => {
    const { dad, sam } = await setupFamily(5, 300)
    const sim = await dad.call('POST', '/v1/me/family/simulate-shift', {})
    const shared = sim.json.result.familyShare as number
    expect(shared).toBeGreaterThan(300)
    const over = await sam.money('/v1/me/family/spend', { amount: 301, merchant: 'Corner shop' })
    expect(over.status).toBe(422)
    expect(over.json.error.code).toBe('limit_exceeded')
    const ok = await sam.money('/v1/me/family/spend', { amount: 200, merchant: 'Corner shop' })
    expect(ok.status).toBe(201)
    const again = await sam.money('/v1/me/family/spend', { amount: 101, merchant: 'Bus' })
    expect(again.status).toBe(422)
    const m = (await fam(sam)).json
    if (m.status !== 'member') throw new Error('member')
    expect(m.availableToYou).toBe(100)
    expect(m.spentThisWeek).toBe(200)
    expect(m.cardSpends[0]?.merchant).toBe('Corner shop')
    // Raise the limit above the pot: the pot balance is the cap.
    const d = (await fam(dad)).json
    if (d.status !== 'earner') throw new Error('earner')
    const member = d.members.find((x) => !x.isYou)!
    await dad.call('POST', '/v1/me/family/members/' + member.id + '/limit', { weeklyLimit: 50000 })
    const tooMuch = await sam.money('/v1/me/family/spend', { amount: shared - 200 + 1 })
    expect(tooMuch.status).toBe(422)
    expect(await globalPostingSum()).toBe(0)
  })

  it('blocks spends while frozen and allows them again after unfreeze; removed members lose access', async () => {
    const { dad, sam, memberId } = await setupFamily(5, 2000)
    await dad.call('POST', '/v1/me/family/simulate-shift', {})
    expect((await dad.call('POST', '/v1/me/family/members/' + memberId + '/freeze', { frozen: true })).status).toBe(200)
    const blocked = await sam.money('/v1/me/family/spend', { amount: 100 })
    expect(blocked.status).toBe(403)
    const m = (await fam(sam)).json
    if (m.status !== 'member') throw new Error('member')
    expect(m.frozen).toBe(true)
    expect(m.availableToYou).toBe(0)
    await dad.call('POST', '/v1/me/family/members/' + memberId + '/freeze', { frozen: false })
    expect((await sam.money('/v1/me/family/spend', { amount: 100 })).status).toBe(201)
    expect((await dad.call('POST', '/v1/me/family/members/' + memberId + '/remove', {})).status).toBe(200)
    expect((await fam(sam)).json.status).toBe('none')
    expect((await sam.money('/v1/me/family/spend', { amount: 100 })).status).toBe(422)
  })

  it('never shows a member the pot total, other members, limits of others, or the earner pay', async () => {
    const { dad, sam } = await setupFamily(5, 2000)
    const other = await adult('Other Member')
    const inv = await dad.call('POST', '/v1/me/family/invites', { contact: '07700 900123' })
    await other.call('POST', '/v1/me/family/invites/accept', { code: inv.json.result.code })
    await dad.call('POST', '/v1/me/family/simulate-shift', {})
    const raw = JSON.stringify((await fam(sam)).json)
    for (const key of ['"pot"', 'balance', 'members', 'invites', 'activity', 'earnedPay', 'shiftPay', 'contributedByYou', 'Other Member'])
      expect(raw).not.toContain(key)
    // Members cannot use earner controls.
    const d = (await fam(dad)).json
    if (d.status !== 'earner') throw new Error('earner')
    expect(d.members.length).toBe(3)
    expect(d.activity.some((a) => a.kind === 'spend' || a.kind === 'contribution')).toBe(true)
    expect((await sam.call('POST', '/v1/me/family/share', { sharePercent: 50, paused: false })).status).toBe(403)
    const otherMember = d.members.find((x) => x.name === 'Other Member')!
    expect((await sam.call('POST', '/v1/me/family/members/' + otherMember.id + '/freeze', { frozen: true })).status).toBe(403)
    expect((await sam.call('POST', '/v1/me/family/invites', { contact: 'x@example.test' })).status).toBe(403)
    expect((await sam.call('POST', '/v1/me/family/simulate-shift', {})).status).toBe(403)
  })

  it('supports a second earner and settles the family share on payday', async () => {
    const { dad } = await setupFamily(5, 2000)
    const mum = await adult('Mum Demo')
    const inv = await dad.call('POST', '/v1/me/family/invites', { contact: 'mum@example.test', role: 'earner' })
    expect((await mum.call('POST', '/v1/me/family/invites/accept', { code: inv.json.result.code })).status).toBe(200)
    const mv = (await fam(mum)).json
    expect(mv.status).toBe('earner')
    await mum.call('POST', '/v1/me/family/share', { sharePercent: 2, paused: false })
    const sim = await mum.call('POST', '/v1/me/family/simulate-shift', {})
    expect(sim.json.result.familyShare).toBe(Math.floor(sim.json.result.earnedAmount * 0.02))
    const before = await mum.state()
    expect(before.balances.creditOutstanding).toBe(0)
    await mum.call('POST', '/v1/me/simulation/advance-month', {})
    const link = await env.DB.prepare('SELECT family_shared FROM work_links WHERE user_id = ?').bind(mum.userId).first<{ family_shared: number }>()
    expect(link?.family_shared).toBe(0)
    expect(await globalPostingSum()).toBe(0)
    expect((await mum.ledgerOk()).ok).toBe(true)
  })

  it('requires login', async () => {
    const c = new Client()
    expect((await c.call('GET', '/v1/me/family')).status).toBe(401)
  })
})
