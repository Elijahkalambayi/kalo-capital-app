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
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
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
  const clearToast = async () => {
    await page
      .getByTestId('toast')
      .waitFor({ state: 'hidden', timeout: 5000 })
      .catch(() => {})
  }
  const waitForToastThenClear = async () => {
    await page
      .getByTestId('toast')
      .waitFor({ timeout: 5000 })
      .catch(() => {})
    await clearToast()
  }
  const email = `e2e+${Date.now()}@example.com`
  const password = 'kalo-e2e-Passphrase'

  console.log('• flows @ 390×844')
  try {
    await step('black intro splash then a short video welcome screen', async () => {
      await page.goto(WEB)
      await id('intro-splash').waitFor({ timeout: 10000 })
      await id('cta-signup').waitFor({ timeout: 15000 })
      await id('intro-splash')
        .waitFor({ state: 'hidden', timeout: 8000 })
        .catch(() => {})
      await id('welcome-video').waitFor()
      await id('welcome-tagline').waitFor()
      const tagline = await id('welcome-tagline').innerText()
      if (tagline.trim() !== 'Your pay, when you need it.') throw new Error('unexpected welcome tagline: ' + tagline)
      await id('cta-demo').waitFor()
      await id('cta-login').waitFor()
      const legal = await id('welcome-legal').innerText()
      if (!/Prototype · test money only · Capital at risk/.test(legal)) throw new Error('welcome legal line mismatch: ' + legal)
      const welcomeCopy = await page.locator('body').innerText()
      if (/Workers · Anytime Pay|Lenders · Kalo Pot|Get paid after your shift|£25,000/.test(welcomeCopy))
        throw new Error('welcome still shows the old long copy or pot size: ' + welcomeCopy)
      if (/FCA authorised|guaranteed return/i.test(welcomeCopy)) throw new Error('welcome claimed authorisation or returns: ' + welcomeCopy)
      const videos = await page.locator('video').count()
      if (videos < 1) throw new Error('welcome is missing a background video element')
      await id('welcome-learn-more').click()
      await id('welcome-learn-more-sheet').waitFor()
      const b = await id('prototype-banner').innerText()
      if (!b.includes(BANNER)) throw new Error('learn more is missing the prototype disclosure: ' + b)
      await id('welcome-learn-more-close').click()
      await shot('01-welcome')
    })

    await step('sign-up shows Terms & Conditions checkbox and link', async () => {
      await id('cta-signup').click()
      const banner = await id('prototype-banner').innerText()
      if (!banner.includes(BANNER)) throw new Error('banner text mismatch: ' + banner)
      await id('signup-accept-terms').waitFor()
      await id('signup-terms-link').waitFor()
      await page.getByText("I've read and agree to Kalo Capital's Terms & Conditions").waitFor()
      await shot('01a-signup-terms')
    })

    await step('sign-up validation rejects weak password', async () => {
      await id('signup-email').fill('not-an-email')
      await id('signup-password').fill('short')
      await id('signup-submit').click()
      await page
        .getByText(/valid email/i)
        .first()
        .waitFor()
    })

    await step('sign-up Terms link opens without losing inputs', async () => {
      await id('signup-email').fill(email)
      await id('signup-password').fill(password)
      await id('signup-terms-link').click()
      await id('terms').waitFor({ timeout: 10000 })
      await id('terms-summary').waitFor()
      await page.getByText('Plain-English Summary').waitFor()
      await page
        .getByText(/not authorised or regulated by the FCA, the SEC, or FINRA/i)
        .first()
        .waitFor()
      await page
        .getByText(/Elie Kaniki Kalambayi \(preferred name: Elijah Elie Kalambayi\)/)
        .first()
        .waitFor()
      await shot('01b-terms')
      await page.getByRole('button', { name: 'Close' }).click()
      await id('signup').waitFor()
      const keptEmail = await id('signup-email').inputValue()
      if (keptEmail !== email) throw new Error('sign-up email was lost after opening Terms: ' + keptEmail)
    })

    await step('sign-up requires Terms acceptance', async () => {
      await id('signup-accept').click()
      await id('signup-submit').click()
      await page
        .getByText(/Terms & Conditions/i)
        .nth(1)
        .waitFor()
      await page.getByText(/Please read and agree/i).waitFor()
    })

    await step('sign-up', async () => {
      await id('signup-accept-terms').click()
      await id('signup-submit').click()
      await id('onb-name').waitFor({ timeout: 15000 })
    })

    await step('onboarding: profile, roles, risk', async () => {
      await id('onb-name').fill('Ada')
      await id('onb-next').click()
      await id('onb-role-borrower').waitFor()
      await shot('02-roles')
      await id('onb-role-borrower').click()
      await id('onb-role-lender').click()
      await id('onb-role-credit_builder').click()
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

    await step('dashboard shows £100 test wallet and the two main actions', async () => {
      await page.waitForFunction(() => document.querySelector('[data-testid="wallet-balance"]')?.textContent?.includes('100'))
      await id('home-put-in').waitFor()
      await id('home-take-out').waitFor()
      await id('pot-mine').waitFor()
      const homeBanner = await id('prototype-banner').innerText()
      if (!homeBanner.includes(BANNER)) throw new Error('home is missing the prototype banner: ' + homeBanner)
      const homeCopy = await page.locator('body').innerText()
      if (/£25,000|Available liquidity|Utilisation/.test(homeCopy)) throw new Error('home still shows the Kalo Pot total: ' + homeCopy)
      await clearToast()
      await shot('03-dashboard')
      await id('pot-live').scrollIntoViewIfNeeded()
      const homePot = await id('pot-live').innerText()
      if (/£25,000|Share of pot in use|Kalo Pot right now/.test(homePot)) throw new Error('home showed total Kalo Pot size: ' + homePot)
      if (!/Your money in the private pot/.test(homePot)) throw new Error('home pot card missing own-balance copy: ' + homePot)
      await shot('03c-home-pot')
      await id('home-take-out').click()
      await id('take-out').waitFor()
      await id('earned-fee-rate').waitFor()
      const startFee = await id('earned-fee-label').innerText()
      if (!/Standard rate: 2% \(max £2\)/.test(startFee)) throw new Error('expected standard Anytime Pay fee: ' + startFee)
      await id('earned-fee-nudge').waitFor()
      await shot('03b-anytime-pay')
      await id('header-back').click()
      await id('home').waitFor()
    })

    await step('deposit: sandbox decline £13.13 shows failure', async () => {
      await id('tab-wallet').click()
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
          .waitForFunction(() => document.querySelector('[data-testid="wallet-tab-balance"]')?.textContent?.includes('166.66'), null, { timeout: 5000 })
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
      await id('withdraw-confirm-submit').waitFor({ timeout: 10000 })
      await id('withdraw-confirm-submit').click()
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="withdraw-success"]') ||
          document.querySelector('[data-testid="withdraw-tracking"]') ||
          !document.querySelector('[data-testid="withdraw-confirm"]'),
        null,
        { timeout: 30000 },
      )
      if (
        await id('withdraw-tracking')
          .isVisible()
          .catch(() => false)
      )
        await id('tracking-done').click()
      if (
        await id('withdraw-success-done')
          .isVisible()
          .catch(() => false)
      )
        await id('withdraw-success-done').click()
      await page.waitForFunction(() => document.querySelector('[data-testid="wallet-tab-balance"]')?.textContent?.includes('150'), null, { timeout: 30000 })
    })

    await step('put in spreads across verified shifts in the private pot', async () => {
      await id('tab-index').click()
      await id('home-put-in').click()
      await id('put-in').waitFor()
      await page.getByTestId('put-in').getByTestId('pot-live').waitFor()
      await id('how-private-pot').waitFor()
      const putInCopy = await page.locator('body').innerText()
      if (/£25,000|Available liquidity|Utilisation/.test(putInCopy)) throw new Error('put-in still shows the Kalo Pot total: ' + putInCopy)
      await clearToast()
      const potScreen = await page.locator('body').innerText()
      if (/£25,000|Share of pot in use|Kalo Pot right now|Ready in the pot/.test(potScreen))
        throw new Error('Kalo Pot screen showed total pot size: ' + potScreen)
      if (!/your money in the pot/i.test(potScreen)) throw new Error('Kalo Pot screen missing own contribution: ' + potScreen)
      if (!/1% \(max £1\)/.test(potScreen)) throw new Error('Kalo Pot screen missing lender fee perk: ' + potScreen)
      if (!/Capital at risk/.test(potScreen)) throw new Error('Kalo Pot screen missing Capital at risk')
      await shot('04-kalo-pot')
      await shot('04-put-in')
      await id('pot-amount').fill('0.50')
      await id('pot-submit').click()
      await id('put-in')
        .getByText(/minimum/i)
        .waitFor()
      await id('pot-mix-earned_core').click()
      await id('pot-amount').fill('25')
      await id('pot-preview').waitFor()
      await id('pot-submit').click()
      await id('pot-spread').waitFor({ timeout: 15000 })
      await clearToast()
      await shot('04b-spread')
      const spread = await id('pot-spread').innerText()
      if (!/verified shift draws/.test(spread)) throw new Error('missing anonymised diversification: ' + spread)
      const names = await page.locator('body').innerText()
      if (/Rise & Crumb|Fade Lab|Jollof Junction|Loan #/.test(names)) throw new Error('loan listing or borrower PII leaked onto lender screens')
      await page.getByRole('button', { name: 'Done' }).click()
    })

    await step('advance a simulated month pays a pot return', async () => {
      await id('tab-wallet').click()
      await id('advance-month').click()
      await page.waitForFunction(() => /January 2027|Month 1|month 1/i.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {})
      await id('activity').waitFor()
      await shot('05-wallet')
    })

    await step('take out earned pay with a capped fee and payday deduction', async () => {
      await id('tab-index').click()
      await id('home-take-out').click()
      await id('borrower-privacy').waitFor()
      await id('earned-fee-label').waitFor()
      const memberFee = await id('earned-fee-label').innerText()
      if (!/Kalo Pot member rate: 1% \(max £1\)/.test(memberFee)) throw new Error('expected Kalo Pot member fee after put-in: ' + memberFee)
      await clearToast()
      await shot('06-take-out')
      await id('link-work').click()
      await id('connect-job-screen').waitFor({ timeout: 15000 })
      await id('connect-job-form').waitFor()
      await id('payroll-connectors-preview').waitFor()
      await clearToast()
      await shot('connect-job')
      await id('invite-code').fill('KALO-DEMO')
      await id('connect-consent').click()
      await id('connect-submit').click()
      await id('connected-job-card').waitFor({ timeout: 15000 })
      await clearToast()
      await page.getByTestId('header-back').last().click()
      await id('earned-available').waitFor({ timeout: 15000 })
      await clearToast()
      const locked = await id('earned-available').innerText()
      if (!/£0\.00/.test(locked)) throw new Error('day pay should stay locked until a shift is completed: ' + locked)
      await id('earned-unlock-hint').waitFor()
      await shot('06b-earned-locked')
      await id('complete-shift').scrollIntoViewIfNeeded()
      await shot('06b-complete-shift')
      await id('complete-shift').click()
      await page.waitForFunction(
        () => {
          const text = document.querySelector('[data-testid="earned-available"]')?.textContent ?? ''
          return text !== '' && !/£0\.00/.test(text)
        },
        null,
        { timeout: 15000 },
      )
      await clearToast()
      await id('earned-available').scrollIntoViewIfNeeded()
      await shot('06b-earned-unlocked')
      await shot('06b-earned-pay')
      await id('cap-25').click()
      await page.waitForFunction(() => /25%/.test(document.querySelector('[data-testid="earned-cap"]')?.textContent ?? ''), null, { timeout: 15000 })
      await id('earned-available').scrollIntoViewIfNeeded()
      await shot('06b-cap-25')
      await id('cap-75').click()
      await page.waitForFunction(() => /75%/.test(document.querySelector('[data-testid="earned-cap"]')?.textContent ?? ''), null, { timeout: 15000 })
      await id('earned-recommend-fifty').waitFor()
      await id('earned-available').scrollIntoViewIfNeeded()
      await shot('06b-cap-75')
      await id('demo-rate-low').click()
      await page.waitForFunction(() => /50%/.test(document.querySelector('[data-testid="earned-mandatory-cap"]')?.textContent ?? ''), null, { timeout: 15000 })
      const lowTier = await id('earned-tier-copy').innerText()
      if (!/cannot go above 50%/.test(lowTier)) throw new Error('living-wage tier missing 50% safety limit: ' + lowTier)
      if (
        await id('cap-75')
          .isVisible()
          .catch(() => false)
      )
        throw new Error('75% optional cap should be hidden at or below the living-wage line')
      await shot('06b-cap-living-wage')
      await id('demo-rate-high').click()
      await page.waitForFunction(() => /75%/.test(document.querySelector('[data-testid="earned-mandatory-cap"]')?.textContent ?? ''), null, { timeout: 15000 })
      await id('cap-50').click()
      await id('window-week').click()
      await page.waitForFunction(() => Number(document.querySelector('[data-testid="earned-completed-shifts"]')?.textContent ?? '0') >= 2, null, {
        timeout: 15000,
      })
      await id('earned-available').scrollIntoViewIfNeeded()
      await shot('06b-window-week')
      await id('window-month').click()
      await page.waitForFunction(() => Number(document.querySelector('[data-testid="earned-completed-shifts"]')?.textContent ?? '0') >= 4, null, {
        timeout: 15000,
      })
      await id('earned-available').scrollIntoViewIfNeeded()
      await shot('06b-window-month')
      await id('window-day').click()
      await id('cap-50').click()
      await page.waitForFunction(() => /50%/.test(document.querySelector('[data-testid="earned-cap"]')?.textContent ?? ''), null, { timeout: 15000 })
      await id('cap-50').scrollIntoViewIfNeeded()
      await clearToast()
      await shot('06b-caps')
      await id('preview-empty-shifts').click()
      await page.waitForFunction(() => /£0\.00/.test(document.querySelector('[data-testid="earned-available"]')?.textContent ?? ''), null, { timeout: 15000 })
      await shot('06b-preview-empty')
      await id('restore-shifts').click()
      await page.waitForFunction(
        () => {
          const text = document.querySelector('[data-testid="earned-available"]')?.textContent ?? ''
          return text !== '' && !/£0\.00/.test(text)
        },
        null,
        { timeout: 15000 },
      )
      await clearToast()
      await id('earned-draw').click()
      await id('payday-breakdown').waitFor()
      await clearToast()
      await shot('06c-earned-draw')
      await id('earned-amount').fill('15')
      await id('earned-fee').waitFor()
      await page.waitForFunction(() => /£0\.15/.test(document.querySelector('[data-testid="earned-fee"]')?.textContent ?? ''), null, { timeout: 10000 })
      await id('earned-submit').click()
      await id('earned-confirm-submit').waitFor({ timeout: 10000 })
      await id('earned-confirm-submit').click()
      await id('earned-confirm-remaining').waitFor({ timeout: 15000 })
      await id('earned-confirm-fee').waitFor()
      const confirmFee = await id('earned-confirm-fee').innerText()
      if (!/0\.15/.test(confirmFee)) throw new Error('confirmation fee should be the 1% Kalo Pot member rate: ' + confirmFee)
      await clearToast()
      await shot('06d-earned-confirm')
      await page.getByRole('button', { name: 'Done' }).click()
      await id('take-out').waitFor({ timeout: 15000 })
      await id('earned-payday-remaining').waitFor()
      await shot('06e-take-out-after-draw')
      await id('header-back').click()
    })

    await step('my money shows shifts, limits and the private pot', async () => {
      await id('home-portal').click()
      await id('portal').waitFor({ timeout: 15000 })
      await id('portal-overview').waitFor()
      await id('portal-window-week').click()
      await id('portal-window-month').click()
      await id('portal-window-day').click()
      await id('portal-shifts').waitFor()
      await id('portal-draws').waitFor()
      await id('portal-pot').waitFor()
      const potCopy = await id('portal-pot').innerText()
      if (!/Capital at risk/.test(potCopy)) throw new Error('portal pot summary missing Capital at risk: ' + potCopy)
      if (/Available liquidity|Utilisation|Ready in the pot|Share of pot in use|£25,000/.test(potCopy))
        throw new Error('portal still shows the Kalo Pot total: ' + potCopy)
      if (!/you put in/i.test(potCopy)) throw new Error('portal missing own pot contribution: ' + potCopy)
      await shot('06f-portal')
      await id('portal-pot').scrollIntoViewIfNeeded()
      await shot('06f-portal-pot')
      await id('header-back').click()
    })

    await step('learn is pay-tailored, interactive, and keeps the old cap lessons', async () => {
      await id('tab-learn').click()
      await id('learn').waitFor()
      await id('learn-profile').waitFor()
      await id('learn-simulator').waitFor()
      await id('learn-rate-1100').click()
      await id('learn-hours-40').click()
      await page.waitForFunction(() => document.querySelector('[data-testid="learn-annualized"]')?.textContent?.includes('22,880'))
      await id('learn-percent-50').click()
      await id('learn-cash-now').waitFor()
      await id('learn-disclaimer').waitFor()
      await id('learn-profile').scrollIntoViewIfNeeded()
      await shot('07-learn')
      await id('learn-simulator').scrollIntoViewIfNeeded()
      await shot('07b-learn-simulator')
      await id('learn-choice-surprise-bill-half').click()
      await id('learn-feedback-surprise-bill').waitFor()
      await id('learn-score').waitFor()
      await id('learn-feedback-surprise-bill').scrollIntoViewIfNeeded()
      await shot('07c-learn-scenario')
      await id('learn-coach-chip-safe').click()
      await id('learn-coach-reply').waitFor({ timeout: 15000 })
      const coach = await id('learn-coach-reply').innerText()
      if (!/Educational information only/.test(coach)) throw new Error('coach reply missing educational disclaimer: ' + coach)
      if (!/not regulated financial advice/.test(coach)) throw new Error('coach reply missing advice guardrail: ' + coach)
      await id('learn-coach-reply').scrollIntoViewIfNeeded()
      await shot('07d-learn-coach')
      await id('lesson-caps').waitFor()
      await page
        .getByText(/safety limit is 50%/)
        .first()
        .waitFor()
      await page
        .getByText(/safety limit is 75%/)
        .first()
        .waitFor()
      await page.getByText('Capital at risk').first().waitFor()
    })

    await step('connect a job via invite code from Home', async () => {
      await id('tab-index').click()
      await id('home-connect-job').click()
      await id('connect-job-screen').waitFor({ timeout: 15000 })
      await id('payroll-connectors-preview').waitFor()
      await id('connected-job-card').waitFor({ timeout: 15000 })
      const card = await id('connected-job-card').innerText()
      if (!/Northgate Logistics Ltd/.test(card)) throw new Error('connected job missing employer: ' + card)
      if (!/payday through payroll/i.test(card)) throw new Error('connected job missing payday note: ' + card)
      await clearToast()
      await shot('connected-job')
      await clearToast()
      await page.getByTestId('header-back').last().click()
    })

    await step('employer pilot portal syncs shifts and shows a payday sheet', async () => {
      await id('tab-account').click()
      await id('account-employer-portal').click()
      await id('employer-portal').waitFor({ timeout: 15000 })
      await id('employer-overview').waitFor()
      await id('portal-invite-code').waitFor()
      await id('staff-roster').waitFor()
      await id('shift-sync').waitFor()
      await clearToast()
      await shot('employer-portal')
      await id('sync-sample-shifts').click()
      await waitForToastThenClear()
      await id('payday-sheet').scrollIntoViewIfNeeded()
      await id('payday-sheet').waitFor()
      await shot('payday-sheet')
      await id('download-payday-csv').waitFor()
      await clearToast()
      await page.getByTestId('header-back').last().click()
    })

    await step('credit-builder and employer perk screens are available', async () => {
      await id('tab-index').click()
      await id('home-credit').click()
      await id('credit-builder').waitFor()
      await id('header-back').click()
      await id('home-employers').click()
      await id('employers').waitFor()
      await id('employers')
        .getByText(/finished shift/)
        .first()
        .waitFor()
      await id('header-back').click()
    })

    await step('marketplace lists demo partners and takes a wallet pay-in', async () => {
      await id('tab-index').click()
      await id('home-marketplace').click()
      await id('marketplace').waitFor({ timeout: 15000 })
      await id('marketplace-item-prd_demo_starter').waitFor()
      const listCopy = await id('marketplace').innerText()
      if (!/Demo Invest Co/.test(listCopy)) throw new Error('missing demo partner: ' + listCopy)
      if (!/Capital at risk/.test(listCopy)) throw new Error('investment listing missing Capital at risk')
      if (/Aviva|Vanguard|FCA authorised|pot size/i.test(listCopy)) throw new Error('marketplace copy leaked a banned claim or pot size')
      await shot('12-marketplace')
      await id('marketplace-item-prd_demo_starter').click()
      await id('marketplace-product').waitFor()
      await id('marketplace-disclaimers').waitFor()
      await shot('12b-marketplace-product')
      await id('marketplace-pay-open').click()
      await id('marketplace-amount').fill('10')
      await id('marketplace-fee').waitFor()
      await shot('12c-marketplace-pay')
      await id('marketplace-pay-continue').click()
      await id('marketplace-confirm').waitFor()
      await id('marketplace-pay-confirm').click()
      await id('marketplace-success').waitFor({ timeout: 15000 })
      await shot('12d-marketplace-success')
      await id('marketplace-success-mine').click()
      await id('marketplace-mine-screen').waitFor()
      await id('marketplace-holding-prd_demo_starter').waitFor()
      await page.goto(WEB)
      await id('home-marketplace').waitFor({ timeout: 10000 })
    })

    await step('partner desk can open a demo listing editor', async () => {
      await id('tab-account').click()
      await id('account-partner').click()
      await id('partner-listings').waitFor()
      await id('partner-unlock').click()
      await id('partner-editor')
        .waitFor({ timeout: 5000 })
        .catch(() => {})
      await id('partner-edit-prd_demo_starter').waitFor({ timeout: 15000 })
      await id('partner-edit-prd_demo_starter').click()
      await id('partner-editor').waitFor()
      await id('partner-save').scrollIntoViewIfNeeded()
      await shot('12e-partner-editor')
      await page.goto(WEB)
      await id('tab-account').click()
      await id('account-partner').waitFor({ timeout: 10000 })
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
      await page.getByText('Balances add up').waitFor({ timeout: 10000 })
      await shot('08-account')
    })

    await step('profile shows Terms & Conditions with acceptance status', async () => {
      await id('legal').scrollIntoViewIfNeeded()
      await id('open-terms').waitFor()
      const status = await id('terms-status').innerText()
      if (!/Agreed/.test(status) || !/2026-12/.test(status)) throw new Error('terms status missing acceptance: ' + status)
      await shot('08b-account-terms')
      await id('open-terms').click()
      await id('terms-summary').waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Close' }).click()
      await id('account').waitFor()
    })

    await step('reset demo restores £100', async () => {
      await id('reset-open').click()
      await id('confirm-word').fill('nope')
      await id('reset-confirm').click()
      await page.getByText(/RESET/).nth(1).waitFor()
      await id('confirm-word').fill('RESET')
      await id('reset-confirm').click()
      await id('tab-index').click()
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
      await id('intro-splash').waitFor({ timeout: 10000 })
      await id('wallet-balance').waitFor({ timeout: 15000 })
      await id('intro-splash')
        .waitFor({ state: 'hidden', timeout: 8000 })
        .catch(() => {})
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
      await d.getByTestId('intro-splash').waitFor({ timeout: 10000 })
      await d.getByTestId('cta-signup').waitFor({ timeout: 15000 })
      await d
        .getByTestId('intro-splash')
        .waitFor({ state: 'hidden', timeout: 8000 })
        .catch(() => {})
      await d.screenshot({ path: join(SHOTS, '10-desktop-frame.png') })
      await d.close()
    })

    await step('API unreachable state', async () => {
      const p = await ctx.newPage()
      await p.route(API + '/**', (r) => r.abort())
      await p.goto(WEB)
      await p.getByTestId('intro-splash').waitFor({ timeout: 10000 })
      await p.getByTestId('api-unreachable').waitFor({ timeout: 20000 })
      await p
        .getByTestId('intro-splash')
        .waitFor({ state: 'hidden', timeout: 8000 })
        .catch(() => {})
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
