import { describe, expect, it } from 'vitest'
import { SHIFT_CSV_HEADER } from '@kalo/shared'
import { Client } from './helpers'

async function completeToday(c: Client) {
  const state = await c.state()
  const today = state.earnedPay.shifts.find((s) => s.dayIndex === state.earnedPay.simDay && !s.unlocked)
  if (!today) throw new Error('no open shift today')
  const done = await c.call('POST', '/v1/me/shifts/complete', { shiftId: today.id })
  if (done.status !== 200) throw new Error(`complete failed ${JSON.stringify(done.json)}`)
}

describe('Connect Your Job and Employer Pilot Portal', () => {
  it('links a worker with a demo invite code and shows the connected job', async () => {
    const c = new Client()
    await c.onboard()
    const linked = await c.call('POST', '/v1/me/work/connect', { inviteCode: 'kalo-demo', consent: true })
    expect(linked.status).toBe(200)
    expect(linked.json.state.earnedPay.linked).toBe(true)
    expect(linked.json.state.earnedPay.connectedJob.employerName).toBe('Northgate Logistics Ltd')
    expect(linked.json.state.earnedPay.connectedJob.payCycleLabel).toBe('Monthly')
    expect(linked.json.state.earnedPay.connectedJob.hourlyRate).toBe(1350)
    expect(linked.json.state.earnedPay.connectedJob.paydayNote).toMatch(/payday through payroll/)
    expect(linked.json.state.earnedPay.availableNow).toBe(0)
  })

  it('links a worker by matching work email domain', async () => {
    const c = new Client()
    await c.onboard()
    const linked = await c.call('POST', '/v1/me/work/connect', { workEmail: 'sam@apex-hospitality.example', consent: true })
    expect(linked.status).toBe(200)
    expect(linked.json.state.earnedPay.connectedJob.employerName).toBe('Apex Hospitality Group')
    expect(linked.json.state.earnedPay.connectedJob.shiftSyncMethod).toBe('work_email')
    expect(linked.json.state.earnedPay.hourlyRate).toBe(1200)
  })

  it('rejects an unknown invite code and lets the worker unlink cleanly', async () => {
    const c = new Client()
    await c.onboard()
    const bad = await c.call('POST', '/v1/me/work/connect', { inviteCode: 'NOPE-CODE', consent: true })
    expect(bad.status).toBe(404)
    await c.call('POST', '/v1/me/work/connect', { inviteCode: 'KALO-DEMO', consent: true })
    const unlinked = await c.call('POST', '/v1/me/work/unlink', {})
    expect(unlinked.status).toBe(200)
    expect(unlinked.json.state.earnedPay.linked).toBe(false)
    expect(unlinked.json.state.earnedPay.connectedJob).toBeNull()
  })

  it('lets a worker switch from one demo employer to another', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/connect', { inviteCode: 'KALO-DEMO', consent: true })
    const switched = await c.call('POST', '/v1/me/work/connect', { inviteCode: 'APEX-LON', consent: true })
    expect(switched.status).toBe(200)
    expect(switched.json.state.earnedPay.connectedJob.employerName).toBe('Apex Hospitality Group')
  })

  it('shows the pilot roster and credits sample shifts into earned pay', async () => {
    const c = new Client()
    const { email } = await c.signup()
    await c.call('POST', '/v1/me/onboarding/identity-check', { legalName: 'Ada Lovelace', consent: true })
    await c.call('POST', '/v1/me/onboarding/complete', { name: 'Ada', roles: ['borrower'], risk: 'balanced' })
    await c.call('POST', '/v1/me/work/connect', { inviteCode: 'KALO-DEMO', consent: true })
    const overview = await c.call('GET', '/v1/pilot/overview?employerId=emp_northgate')
    expect(overview.status).toBe(200)
    expect(overview.json.employer.inviteCode).toBe('KALO-DEMO')
    expect(overview.json.employer.statusBadge).toMatch(/Pilot Prototype/)
    expect(overview.json.staff.some((s: { email: string }) => s.email === email)).toBe(true)
    expect(JSON.stringify(overview.json)).not.toMatch(/availableLiquidity|utilisation|seedLiquidity/)

    const before = await c.state()
    const synced = await c.call('POST', '/v1/pilot/shifts/sync', { employerId: 'emp_northgate' })
    expect(synced.status).toBe(200)
    expect(synced.json.result.credited).toBeGreaterThan(0)
    const after = await c.state()
    expect(after.earnedPay.verifiedEarnings).toBeGreaterThan(before.earnedPay.verifiedEarnings)
    expect(after.earnedPay.availableNow).toBeGreaterThan(0)
  })

  it('parses a shift CSV and credits the linked worker immediately', async () => {
    const c = new Client()
    const { email } = await c.signup()
    await c.call('POST', '/v1/me/onboarding/identity-check', { legalName: 'Ada Lovelace', consent: true })
    await c.call('POST', '/v1/me/onboarding/complete', { name: 'Ada', roles: ['borrower'], risk: 'balanced' })
    await c.call('POST', '/v1/me/work/connect', { inviteCode: 'KALO-DEMO', consent: true })
    const overview = await c.call('GET', '/v1/pilot/overview?employerId=emp_northgate')
    const csv = `${SHIFT_CSV_HEADER}\n${email},${overview.json.sampleCsvDate},4,13.50\n`
    const uploaded = await c.call('POST', '/v1/pilot/shifts/csv', { employerId: 'emp_northgate', csv })
    expect(uploaded.status).toBe(200)
    expect(uploaded.json.result.credited).toBe(1)
    const state = await c.state()
    expect(state.earnedPay.shifts.some((s) => s.label.startsWith('CSV shift'))).toBe(true)
    expect(state.earnedPay.availableNow).toBeGreaterThan(0)
  })

  it('builds a payday deduction sheet from open Anytime Pay draws', async () => {
    const c = new Client()
    await c.onboard()
    await c.call('POST', '/v1/me/work/connect', { inviteCode: 'KALO-DEMO', consent: true })
    await completeToday(c)
    const draw = await c.money('/v1/me/earned/draw', { amount: 1500, currency: 'GBP' })
    expect(draw.status).toBe(201)
    const overview = await c.call('GET', '/v1/pilot/overview?employerId=emp_northgate')
    const email = (await c.state()).user.email
    const row = overview.json.payday.rows.find((r: { email: string }) => r.email === email)
    expect(row.drawsCount).toBe(1)
    expect(row.grossDrawn).toBe(1500)
    expect(row.feeTotal).toBe(30)
    expect(row.totalPayrollDeduction).toBe(1530)
    expect(overview.json.payday.csv).toContain('employee_name,email,draws_count,gross_drawn,fee_total,total_payroll_deduction,pay_date')
    expect(overview.json.payday.csv).toContain('15.00,0.30,15.30')
  })

  it('creates a new pilot employer that workers can join with the new invite code', async () => {
    const founder = new Client()
    await founder.onboard()
    const created = await founder.call('POST', '/v1/pilot/employers', {
      name: 'Harbour Care Ltd',
      inviteCode: 'HARBOUR-1',
      workEmailDomain: 'harbour-care.example',
      payCycle: 'fortnightly',
      hourlyRate: 1250,
    })
    expect(created.status).toBe(201)
    const worker = new Client()
    await worker.onboard()
    const linked = await worker.call('POST', '/v1/me/work/connect', { inviteCode: 'HARBOUR-1', consent: true })
    expect(linked.status).toBe(200)
    expect(linked.json.state.earnedPay.connectedJob.employerName).toBe('Harbour Care Ltd')
    expect(linked.json.state.earnedPay.connectedJob.payCycleLabel).toBe('Every two weeks')
  })
})
