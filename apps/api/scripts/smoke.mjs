#!/usr/bin/env node
// End-to-end smoke test against a running API (default http://127.0.0.1:8787). Uses only test money.
const BASE = process.env.API_URL ?? 'http://127.0.0.1:8787'
let token = ''
let n = 0
const key = (p) => `${p}-${Date.now()}-${++n}`
async function call(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json, replayed: res.headers.get('Idempotent-Replayed') }
}
const gbp = (p) => `£${(p / 100).toFixed(2)}`
function expect(cond, msg, extra) {
  if (!cond) {
    console.error('FAIL:', msg, extra ? JSON.stringify(extra).slice(0, 600) : '')
    process.exit(1)
  }
  console.log('ok  ', msg)
}
const email = `smoke+${Date.now()}@example.test`
let r = await call('POST', '/v1/auth/signup', { email, password: 'correct horse battery', acceptPrototypeTerms: true, acceptTerms: true })
expect(r.status === 201, 'signup', r.json)
token = r.json.tokens.accessToken
const refreshToken = r.json.tokens.refreshToken
r = await call('POST', '/v1/me/onboarding/identity-check', { legalName: 'Ada Lovelace', consent: true })
expect(r.status === 200 && r.json.state.user.identityStatus === 'passed', 'identity check passed', r.json)
r = await call('POST', '/v1/me/onboarding/complete', { name: 'Ada', roles: ['borrower', 'lender'], risk: 'balanced' })
expect(r.status === 200 && r.json.state.balances.wallet === 10000, `onboarded with ${gbp(10000)}`, r.json)
const dk = key('dep')
r = await call('POST', '/v1/me/wallet/deposits', { amount: 5000, currency: 'GBP' }, { 'Idempotency-Key': dk })
expect(r.status === 200 && r.json.state.balances.wallet === 15000, 'deposit £50 settled', r.json)
r = await call('POST', '/v1/me/wallet/deposits', { amount: 5000, currency: 'GBP' }, { 'Idempotency-Key': dk })
expect(r.replayed === 'true' && r.json.state.balances.wallet === 15000, 'deposit replay did not double-credit', r.json)
r = await call('POST', '/v1/me/wallet/deposits', { amount: 6000, currency: 'GBP' }, { 'Idempotency-Key': dk })
expect(r.status === 422 && r.json.error.code === 'idempotency_key_reused', 'key reuse with different body rejected')
r = await call('POST', '/v1/me/wallet/deposits', { amount: 1313, currency: 'GBP' }, { 'Idempotency-Key': key('dep') })
expect(r.json.result.payment.status === 'failed' && r.json.state.balances.wallet === 15000, 'magic 1313 declined', r.json)
r = await call('POST', '/v1/me/wallet/withdrawals', { amount: 99999, currency: 'GBP' }, { 'Idempotency-Key': key('wd') })
expect(r.status === 422 && r.json.error.code === 'insufficient_funds', 'over-withdrawal refused', r.json)
r = await call('POST', '/v1/me/wallet/withdrawals', { amount: 2000, currency: 'GBP' }, { 'Idempotency-Key': key('wd') })
expect(r.json.state.balances.wallet === 13000, 'withdraw £20', r.json)
r = await call('GET', '/v1/me/opportunities')
const opp = r.json.opportunities.find((o) => o.status === 'open')
expect(!!opp, `opportunities listed (${r.json.opportunities.length})`)
r = await call('POST', '/v1/me/investments', { opportunityId: opp.id, amount: 100, currency: 'GBP' }, { 'Idempotency-Key': key('inv') })
expect(r.status === 201 && r.json.state.balances.invested === 100, 'invest £1', r.json)
r = await call('POST', '/v1/me/investments', { opportunityId: opp.id, amount: 1000, currency: 'GBP' })
expect(r.status === 428, 'money endpoint without Idempotency-Key refused')
r = await call('POST', '/v1/me/credit/apply', {})
expect(r.status === 200, `credit apply: approved=${r.json?.result?.approved} score=${r.json?.result?.score} limit=${gbp(r.json?.result?.limit ?? 0)}`, r.json)
if (r.json.result.approved) {
  r = await call('POST', '/v1/me/credit/draw', { amount: 5000, term: 3 }, { 'Idempotency-Key': key('draw') })
  expect(r.status === 201, 'draw £50 over 3 months', r.json)
  const owed = r.json.state.balances.creditOutstanding
  r = await call('POST', '/v1/me/simulation/advance-month', {})
  expect(r.status === 200, `advance month: ${r.json?.message}`, r.json)
  r = await call('POST', '/v1/me/credit/repay', {}, { 'Idempotency-Key': key('repay') })
  expect(r.status === 200, `repay: ${r.json?.message}`, r.json)
  r = await call('POST', '/v1/me/credit/settle', {}, { 'Idempotency-Key': key('settle') })
  expect(r.status === 200 && r.json.state.balances.creditOutstanding === 0, `settle: ${r.json?.message} (owed was ${gbp(owed)})`, r.json)
}
for (let i = 0; i < 3; i++) r = await call('POST', '/v1/me/simulation/advance-month', {})
expect(r.status === 200, `advance 3 more months: ${r.json.message}`)
r = await call('GET', '/v1/me/ledger/check')
expect(r.json.ok === true, `ledger self-check ok (${r.json.entries} entries, ${r.json.postings} postings)`, r.json)
r = await call('POST', '/v1/me/account/reset', { confirm: 'RESET' })
expect(r.status === 200 && r.json.state.balances.wallet === 10000 && r.json.state.sim.month === 0, 'reset demo', r.json)
r = await call('POST', '/v1/auth/refresh', { refreshToken })
expect(r.status === 200, 'refresh rotates')
r = await call('POST', '/v1/auth/refresh', { refreshToken })
expect(r.status === 401, 'reused refresh token rejected (session revoked)')
console.log('\nSmoke test passed.')
