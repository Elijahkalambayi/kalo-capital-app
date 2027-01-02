#!/usr/bin/env node
/**
 * Live smoke test of the deployed web preview against the deployed API (test money only).
 * Signs up a throwaway user, onboards, checks the £100 test wallet, then deletes the account.
 *
 *   npm run test:e2e:live -w @kalo/mobile
 *   LIVE_WEB=https://<hash>.kalo-capital-app.pages.dev npm run test:e2e:live -w @kalo/mobile
 */
import { chromium } from 'playwright'

const WEB = process.env.LIVE_WEB ?? 'https://kalo-capital-app.pages.dev'
const email = `live-e2e+${Date.now()}@example.test`
const password = `live-e2e-${Math.random().toString(36).slice(2, 12)}`
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const apiCalls = []
const errors = []
page.on('response', (r) => r.url().includes('workers.dev') && apiCalls.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()}`))
page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()} ${r.failure()?.errorText}`))
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`))
const id = (t) => page.getByTestId(t).first()
let failed = false
const step = async (name, fn) => {
  try {
    await fn()
    console.log(`  ✓ ${name}`)
  } catch (e) {
    failed = true
    console.log(
      `  ✗ ${name}\n    ${String(e?.message ?? e)
        .split('\n')
        .slice(0, 4)
        .join('\n    ')}`,
    )
    throw e
  }
}
try {
  await step(`open ${WEB}`, async () => {
    await page.goto(WEB)
    await id('cta-signup').waitFor({ timeout: 20000 })
    if (await page.getByTestId('api-unreachable').count()) throw new Error('API unreachable notice is showing')
  })
  await step('sign up', async () => {
    await id('cta-signup').click()
    await id('signup-email').fill(email)
    await id('signup-password').fill(password)
    await id('signup-accept').click()
    await id('signup-accept-terms').click()
    await id('signup-submit').click()
    await id('onb-name').waitFor({ timeout: 20000 })
  })
  await step('onboarding + simulated ID check', async () => {
    await id('onb-name').fill('Ada')
    await id('onb-next').click()
    await id('onb-role-borrower').click()
    await id('onb-role-lender').click()
    await id('onb-next').click()
    await id('onb-risk-balanced').click()
    await id('onb-next').click()
    await id('onb-legal-name').fill('Ada Lovelace')
    await id('onb-consent').click()
    await id('onb-verify').click()
    await id('wallet-balance').waitFor({ timeout: 20000 })
  })
  await step('dashboard shows £100 test wallet', async () => {
    await page.waitForFunction(() => globalThis.document.querySelector('[data-testid="wallet-balance"]')?.textContent?.includes('100'), null, {
      timeout: 15000,
    })
    await page.screenshot({ path: 'screenshots/live-dashboard.png' })
  })
  await step('delete the test account', async () => {
    await id('tab-account').click()
    await id('delete-open').click()
    await id('delete-password').fill(password)
    await id('confirm-word').fill('DELETE')
    await id('delete-confirm').click()
    await id('cta-signup').waitFor({ timeout: 20000 })
  })
} catch {
  await page.screenshot({ path: 'screenshots/live-failure.png' }).catch(() => {})
} finally {
  await browser.close()
}
console.log('API calls seen:\n  ' + apiCalls.join('\n  '))
if (errors.length) console.log('Errors:\n  ' + errors.join('\n  '))
process.exit(failed ? 1 : 0)
