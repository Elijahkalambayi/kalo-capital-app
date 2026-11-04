#!/usr/bin/env node
/* global document, window, Event -- browser globals used inside page.evaluate() callbacks */
/**
 * Headless end-to-end test of the web build at a 390×844 phone viewport.
 *
 * 1. Starts an isolated API (wrangler dev + fresh local D1) on :8789
 * 2. Exports the web app pointed at it (dist-e2e/) and serves it on :8099 with SPA fallback
 * 3. Drives every flow with Playwright: sign-up → onboarding (incl. a rejected ID check) →
 *    deposit (incl. sandbox decline) → withdraw → invest → advance month → credit →
 *    trust → settings → reset → log out → log in → delete; plus offline/unreachable states.
 * 4. Writes screenshots to ./screenshots
 *
 *   npm run test:e2e            (from apps/mobile)
 *   E2E_SKIP_BUILD=1 npm run test:e2e   reuse an existing dist-e2e
 */
import { spawn, spawnSync } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const app = resolve(here, '..')
const apiDir = resolve(app, '../api')
const API = 'http://127.0.0.1:8789'
const WEB_PORT = 8099
const WEB = `http://localhost:${WEB_PORT}`
const SHOTS = join(app, 'screenshots')
const BANNER = 'Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered.'
mkdirSync(SHOTS, { recursive: true })

const procs = []
let failures = 0
let passes = 0
const cleanup = () => {
  for (const p of procs) {
    try {
      process.kill(-p.pid, 'SIGTERM')
    } catch {
      /* gone */
    }
  }
}
process.on('exit', cleanup)
process.on('SIGINT', () => process.exit(130))

async function startApi() {
  const persist = mkdtempSync(join(tmpdir(), 'kalo-e2e-'))
  const r = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist], { cwd: apiDir, encoding: 'utf8' })
  if (r.status !== 0) throw new Error('migrations failed\n' + r.stdout + r.stderr)
  const p = spawn(
    'npx',
    [
      'wrangler',
      'dev',
      '--port',
      '8789',
      '--persist-to',
      persist,
      '--var',
      `CORS_ORIGINS:${WEB}`,
      '--var',
      'PBKDF2_ITERATIONS:20000',
      '--log-level',
      'warn',
      '--test-scheduled',
    ],
    {
      cwd: apiDir,
      stdio: 'ignore',
      detached: true,
    },
  )
  procs.push(p)
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(API + '/health')).ok) return
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('API did not start')
}

function build() {
  if (process.env.E2E_SKIP_BUILD && existsSync(join(app, 'dist-e2e/index.html'))) return
  const r = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', 'dist-e2e'], {
    cwd: app,
    env: { ...process.env, CI: '1', EXPO_PUBLIC_API_URL: API },
    encoding: 'utf8',
  })
  if (r.status !== 0) throw new Error('web export failed\n' + r.stdout.slice(-3000) + r.stderr.slice(-3000))
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
}
function serve(root) {
  const s = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0])
    let f = join(root, url)
    if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) f = join(root, 'index.html') // _redirects: /* /index.html 200
    res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' })
    createReadStream(f).pipe(res)
  })
  return new Promise((r) => s.listen(WEB_PORT, () => r(s)))
}

async function step(name, fn) {
  const t = Date.now()
  try {
    await fn()
    passes++
    console.log(`  ✓ ${name} (${Date.now() - t}ms)`)
  } catch (e) {
    failures++
    console.log(
      `  ✗ ${name}\n    ${String(e?.message ?? e)
        .split('\n')
        .slice(0, 6)
        .join('\n    ')}`,
    )
    throw e
  }
}

async function main() {
  console.log('• starting isolated API on :8789')
  await startApi()
  console.log('• exporting web build')
  build()
  const server = await serve(join(app, 'dist-e2e'))
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const id = (t) => page.getByTestId(t).first()
  const shot = (n) => page.screenshot({ path: join(SHOTS, `${n}.png`) })
  const email = `e2e+${Date.now()}@example.com`
  const password = 'kalo-e2e-Passphrase'

  console.log('• flows @ 390×844')
  try {
    await step('welcome renders with verbatim prototype banner', async () => {
      await page.goto(WEB)
      await id('cta-signup').waitFor()
      const b = await id('prototype-banner').innerText()
      if (!b.includes(BANNER)) throw new Error('banner text mismatch: ' + b)
      await shot('01-welcome')
    })

    await step('sign-up validation rejects weak password', async () => {
      await id('cta-signup').click()
      await id('signup-email').fill('not-an-email')
      await id('signup-password').fill('short')
      await id('signup-submit').click()
      await page
        .getByText(/valid email/i)
        .first()
        .waitFor()
    })

    await step('sign-up', async () => {
      await id('signup-email').fill(email)
      await id('signup-password').fill(password)
      await id('signup-accept').click()
      await id('signup-submit').click()
      await id('onb-name').waitFor({ timeout: 15000 })
    })

    await step('onboarding: profile, goal, risk', async () => {
      await id('onb-name').fill('Ada')
      await id('onb-next').click()
      await id('onb-goal-invest').click()
      await id('onb-next').click()
      await id('onb-risk-balanced').click()
      await id('onb-next').click()
      await id('onb-legal-name').waitFor()
    })

    await step('onboarding: simulated ID check rejects, then passes', async () => {
      await id('onb-legal-name').fill('Reject Me')
      await id('onb-consent').click()
      await id('onb-verify').click()
      await id('id-rejected').waitFor({ timeout: 10000 })
      await shot('02-id-rejected')
      await id('onb-legal-name').fill('Ada Lovelace')
      await id('onb-verify').click()
      await id('wallet-balance').waitFor({ timeout: 15000 })
    })

    await step('dashboard shows £100 test wallet and trust gauge', async () => {
      await page.waitForFunction(() => document.querySelector('[data-testid="wallet-balance"]')?.textContent?.includes('100'))
      await id('home-trust').waitFor()
      await shot('03-dashboard')
    })

    await step('deposit: sandbox decline £13.13 shows failure', async () => {
      await id('home-deposit').click()
      await id('deposit-amount').fill('13.13')
      await id('deposit-submit').click()
      await id('deposit-error').waitFor({ timeout: 15000 })
    })

    await step('deposit: £66.66 outage → processing → settled by outbox retry (cron)', async () => {
      await id('deposit-amount').fill('66.66')
      await id('deposit-submit').click()
      await id('deposit-tracking').waitFor({ timeout: 15000 })
      await page.getByText('Payment processing').waitFor()
      await shot('03b-payment-processing')
      await id('tracking-done').click()
      await id('pending-payments').waitFor({ timeout: 10000 })
      // Outbox backoff is ~30s ±20%; fire the cron trigger until it is due and settles.
      const deadline = Date.now() + 75000
      while (Date.now() < deadline) {
        await fetch(API + '/__scheduled?cron=*+*+*+*+*').catch(() => {})
        const ok = await page
          .waitForFunction(() => document.querySelector('[data-testid="wallet-balance"]')?.textContent?.includes('166.66'), null, { timeout: 5000 })
          .then(() => true)
          .catch(() => false)
        if (ok) return
      }
      throw new Error('payment did not settle after outbox retry')
    })

    await step('withdraw: over-balance validation, then £16.66', async () => {
      await id('home-withdraw').click()
      await id('withdraw-amount').fill('9999')
      await id('withdraw-submit').click()
      await page
        .getByTestId('withdraw-screen')
        .getByText(/more than|exceeds|only have|available/i)
        .first()
        .waitFor()
      await id('withdraw-amount').fill('16.66')
      await id('withdraw-submit').click()
      await page.waitForFunction(
        () => !document.querySelector('[data-testid="withdraw-screen"]') || document.querySelector('[data-testid="withdraw-tracking"]'),
        null,
        { timeout: 30000 },
      )
      if (
        await id('withdraw-tracking')
          .isVisible()
          .catch(() => false)
      )
        await id('tracking-done').click()
      await page.waitForFunction(() => document.querySelector('[data-testid="wallet-balance"]')?.textContent?.includes('150'), null, { timeout: 30000 })
    })

    await step('invest from £1 in a P2P opportunity', async () => {
      await id('tab-invest').click()
      const card = page.locator('[data-testid^="opp-"]').first()
      await card.waitFor()
      await shot('04-invest')
      await card.click()
      await id('invest-amount').fill('0.50')
      await id('invest-submit').click()
      await page
        .getByText(/minimum|at least/i)
        .first()
        .waitFor()
      await id('invest-amount').fill('25')
      await id('invest-preview').waitFor()
      await id('invest-submit').click()
      await page.getByText('You: £25.00').first().waitFor({ timeout: 15000 })
      await id('invest-tabs-portfolio').click()
      await id('portfolio-summary').waitFor({ timeout: 15000 })
    })

    await step('advance a simulated month pays interest', async () => {
      const before = await id('portfolio-earned').innerText()
      await id('tab-index').click()
      await id('advance-month').click()
      await page
        .waitForFunction(() => /Month 1|month 1/i.test(document.querySelector('[data-testid="sim-month"]')?.textContent ?? ''), null, { timeout: 15000 })
        .catch(() => {})
      await id('tab-invest').click()
      await id('invest-tabs-portfolio').click()
      await page.waitForFunction((b) => document.querySelector('[data-testid="portfolio-earned"]')?.textContent !== b, before, { timeout: 15000 })
      await shot('05-portfolio')
    })

    await step('credit: apply, draw, repay, settle', async () => {
      await id('tab-credit').click()
      for (let i = 0; i < 6; i++) {
        await id('credit-apply').click()
        await Promise.race([id('credit-limit').waitFor({ timeout: 15000 }), id('credit-declined').waitFor({ timeout: 15000 })])
        if (
          await id('credit-limit')
            .isVisible()
            .catch(() => false)
        )
          break
        // Build history: advance a month and try again
        await id('tab-index').click()
        await id('advance-month').click()
        await page.waitForTimeout(800)
        await id('tab-credit').click()
      }
      await id('credit-limit').waitFor()
      await shot('06-credit-approved')
      await id('credit-borrow').click()
      await id('draw-amount').fill('20')
      await id('draw-term-3').click()
      await id('draw-preview').waitFor()
      await id('draw-submit').click()
      await page
        .getByText(/confirm|read the schedule|tick/i)
        .first()
        .waitFor()
      await id('draw-ack').click()
      await id('draw-submit').click()
      await id('credit-outstanding').waitFor({ timeout: 15000 })
      await id('credit-schedule').waitFor()
      await id('credit-repay').click()
      await page.waitForTimeout(1200)
      await id('credit-settle').click()
      await page
        .getByText(/settle|confirm/i)
        .first()
        .waitFor()
      const confirmBtn = page.getByTestId('credit-settle-confirm')
      if (await confirmBtn.count()) await confirmBtn.click()
      await id('credit-borrow').waitFor({ timeout: 15000 })
    })

    await step('trust breakdown, history and tips', async () => {
      await id('tab-trust').click()
      await id('trust-factors').waitFor()
      await id('trust-history').waitFor()
      await id('trust-tips').waitFor()
      await shot('07-trust')
    })

    await step('settings: hide balances masks the wallet', async () => {
      await id('tab-account').click()
      await id('toggle-hide').click()
      await id('tab-index').click()
      await page.waitForFunction(() => document.querySelector('[data-testid="wallet-balance"]')?.textContent?.includes('•'), null, { timeout: 10000 })
      await id('tab-account').click()
      await id('toggle-hide').click()
    })

    await step('ledger self-check is balanced', async () => {
      await id('ledger-check').click()
      await page.getByText('Ledger balanced').waitFor({ timeout: 10000 })
      await shot('08-account')
    })

    await step('reset demo restores £100', async () => {
      await id('reset-open').click()
      await id('confirm-word').fill('nope')
      await id('reset-confirm').click()
      await page.getByText(/RESET/).nth(1).waitFor()
      await id('confirm-word').fill('RESET')
      await id('reset-confirm').click()
      await id('tab-index').click()
      await page.waitForFunction(() => /£100\.00/.test(document.querySelector('[data-testid="wallet-balance"]')?.textContent ?? ''), null, { timeout: 15000 })
    })

    await step('log out, wrong password, log in', async () => {
      await id('tab-account').click()
      await id('logout').click()
      await id('cta-login').click()
      await id('login-email').fill(email)
      await id('login-password').fill('wrong-password-123')
      await id('login-submit').click()
      await id('login-error').waitFor({ timeout: 10000 })
      await id('login-password').fill(password)
      await id('login-submit').click()
      await id('wallet-balance').waitFor({ timeout: 15000 })
    })

    await step('session survives a reload', async () => {
      await page.reload()
      await id('wallet-balance').waitFor({ timeout: 15000 })
    })

    await step('offline: cached data stays and a banner appears', async () => {
      await ctx.setOffline(true)
      await page.evaluate(() => window.dispatchEvent(new Event('offline')))
      await page
        .getByText(/offline/i)
        .first()
        .waitFor({ timeout: 10000 })
      await id('wallet-balance').waitFor()
      await shot('09-offline')
      await ctx.setOffline(false)
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
    })

    await step('delete account', async () => {
      await id('tab-account').click()
      await id('delete-open').click()
      await id('delete-password').fill(password)
      await id('confirm-word').fill('DELETE')
      await id('delete-confirm').click()
      await id('cta-signup').waitFor({ timeout: 15000 })
    })

    await step('desktop shows the app inside a phone frame', async () => {
      const d = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      await d.goto(WEB)
      await d.getByTestId('phone-frame').waitFor()
      await d.screenshot({ path: join(SHOTS, '10-desktop-frame.png') })
      await d.close()
    })

    await step('API unreachable state', async () => {
      const p = await ctx.newPage()
      await p.route(API + '/**', (r) => r.abort())
      await p.goto(WEB)
      await p.getByTestId('api-unreachable').waitFor({ timeout: 20000 })
      await p.close()
    })

    if (errors.length) {
      failures++
      console.log('  ✗ uncaught page errors:\n    ' + errors.join('\n    '))
    }
  } catch {
    await shot('failure').catch(() => {})
  } finally {
    await browser.close()
    server.close()
  }
  console.log(`\n${passes} passed, ${failures} failed — screenshots in ${SHOTS}`)
  process.exit(failures ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
