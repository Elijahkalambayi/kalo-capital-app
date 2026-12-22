#!/usr/bin/env node
/**
 * Load test: autocannon against a local `wrangler dev` (workerd + local SQLite D1).
 *
 *   npm run loadtest                 # starts its own wrangler dev on :8788 with a throwaway DB
 *   API_URL=http://127.0.0.1:8787 npm run loadtest   # reuse a running server
 *
 * Env: DURATION (s, default 15), CONNECTIONS (default 50), USERS (default 120).
 * Each virtual user stays under the per-user API rate limit, so 429s indicate
 * a real limit being hit, not a test artefact. After the run it verifies the
 * ledger (every entry balanced, cached balances == postings) — the number that
 * matters for a bank is "zero money errors", not peak RPS.
 *
 * Caveat (printed in the report): local workerd + SQLite on one machine is not
 * Cloudflare's edge + D1. Use the numbers for regressions, not capacity planning.
 */
import autocannon from 'autocannon'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir, cpus, totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const DURATION = Number(process.env.DURATION ?? 15)
const CONNECTIONS = Number(process.env.CONNECTIONS ?? 50)
const USERS = Number(process.env.USERS ?? 120)
let BASE = process.env.API_URL
let server

function adminToken() {
  // Local .dev.vars only; the value is used in a header and never printed.
  const m = readFileSync(join(root, '.dev.vars'), 'utf8').match(/^ADMIN_TOKEN=(.+)$/m)
  return m?.[1]?.trim() || ''
}

async function startServer() {
  const persist = mkdtempSync(join(tmpdir(), 'kalo-load-'))
  const run = (args) =>
    new Promise((resolve, reject) => {
      const p = spawn('npx', ['wrangler', ...args], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''
      p.stdout.on('data', (d) => (out += d))
      p.stderr.on('data', (d) => (out += d))
      p.on('exit', (code) => (code === 0 ? resolve(out) : reject(new Error(out.slice(-2000)))))
    })
  await run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist])
  // Low PBKDF2 cost only so that signing up 100+ users is quick; the measured endpoints don't hash.
  server = spawn('npx', ['wrangler', 'dev', '--port', '8788', '--persist-to', persist, '--var', 'PBKDF2_ITERATIONS:10000', '--log-level', 'warn'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  BASE = 'http://127.0.0.1:8788'
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(BASE + '/health')).ok) return
    } catch {
      // not up yet / already stopped
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('wrangler dev did not start')
}

const stop = () => {
  if (server) {
    try {
      process.kill(-server.pid, 'SIGTERM')
    } catch {
      // not up yet / already stopped
    }
  }
}
process.on('exit', stop)
process.on('SIGINT', () => process.exit(130))

async function call(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) })
  return { status: res.status, json: await res.json().catch(() => null) }
}

async function makeUsers(n) {
  const users = []
  const batch = 10
  for (let i = 0; i < n; i += batch) {
    const made = await Promise.all(
      Array.from({ length: Math.min(batch, n - i) }, async (_, j) => {
        const ip = `10.77.${Math.floor((i + j) / 15)}.${(i + j) % 15}` // <20 signups per IP per minute
        const s = await call(
          'POST',
          '/v1/auth/signup',
          { email: `load+${randomUUID()}@example.test`, password: 'correct horse battery', acceptPrototypeTerms: true, acceptTerms: true },
          { 'CF-Connecting-IP': ip },
        )
        if (s.status !== 201) throw new Error(`signup ${s.status} ${JSON.stringify(s.json)}`)
        const auth = { Authorization: `Bearer ${s.json.tokens.accessToken}`, 'CF-Connecting-IP': ip }
        await call('POST', '/v1/me/onboarding/identity-check', { legalName: 'Load Tester', consent: true }, auth)
        const o = await call('POST', '/v1/me/onboarding/complete', { name: 'Load', roles: ['borrower', 'lender'], risk: 'balanced' }, auth)
        if (o.status !== 200) throw new Error(`onboard ${o.status}`)
        return auth
      }),
    )
    users.push(...made)
  }
  return users
}

function run(title, opts) {
  return new Promise((resolve, reject) => {
    const inst = autocannon({ url: BASE, connections: CONNECTIONS, duration: DURATION, ...opts }, (err, res) => (err ? reject(err) : resolve({ title, res })))
    autocannon.track(inst, { renderProgressBar: false, renderResultsTable: false, renderLatencyTable: false })
  })
}

function summarise({ title, res }) {
  const codes = Object.fromEntries(Object.entries(res.statusCodeStats ?? {}).map(([k, v]) => [k, v.count]))
  return {
    scenario: title,
    requests: res.requests.total,
    rps_avg: Math.round(res.requests.average),
    latency_ms_p50: res.latency.p50,
    latency_ms_p97_5: res.latency.p97_5,
    latency_ms_p99: res.latency.p99,
    latency_ms_max: res.latency.max,
    non2xx: res.non2xx,
    errors: res.errors,
    timeouts: res.timeouts,
    statusCodes: codes,
  }
}

if (!BASE) await startServer()
console.log(`Target ${BASE}; ${USERS} users, ${CONNECTIONS} connections, ${DURATION}s per scenario`)
const users = await makeUsers(USERS)
let u = 0
const nextUser = () => users[u++ % users.length]
const results = []

results.push(summarise(await run('GET /health (no DB)', { requests: [{ method: 'GET', path: '/health' }] })))
results.push(
  summarise(
    await run('GET /v1/me/state (authenticated read: ~12 queries)', {
      requests: [{ method: 'GET', path: '/v1/me/state', setupRequest: (r) => ({ ...r, headers: nextUser() }) }],
    }),
  ),
)
// Money writes: alternate £1 deposits and £1 withdrawals with fresh idempotency keys.
let flip = 0
results.push(
  summarise(
    await run('POST deposit/withdraw £1 (ledger write: idempotency + balanced batch)', {
      requests: [
        {
          method: 'POST',
          setupRequest: (r) => {
            const dep = flip++ % 2 === 0
            return {
              ...r,
              path: dep ? '/v1/me/wallet/deposits' : '/v1/me/wallet/withdrawals',
              headers: { ...nextUser(), 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
              body: JSON.stringify({ amount: 100, currency: 'GBP' }),
            }
          },
        },
      ],
    }),
  ),
)

const token = adminToken()
const check = token ? await call('GET', '/admin/ledger/check', undefined, { Authorization: `Bearer ${token}` }) : { status: 0, json: null }
const report = {
  when: new Date().toISOString(),
  machine: { cpus: cpus().length, cpuModel: cpus()[0]?.model, memoryGb: Math.round(totalmem() / 2 ** 30) },
  config: { duration_s: DURATION, connections: CONNECTIONS, users: USERS, target: BASE },
  results,
  ledgerCheckAfterRun: check.json
    ? { ok: check.json.ok, unbalancedEntries: check.json.unbalancedEntries?.length, accountsChecked: check.json.accounts?.length }
    : 'skipped (no ADMIN_TOKEN)',
  caveat:
    'Local wrangler dev (workerd + SQLite file) on one machine. Production D1 has network latency per query and a single-writer primary per database; numbers here are for regressions, not capacity planning.',
}
console.log(JSON.stringify(report, null, 2))
writeFileSync(join(root, '..', '..', 'docs', 'loadtest-results.json'), JSON.stringify(report, null, 2) + '\n')
process.exit(0)
