import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { createSandboxBundle, signSandboxPayload, SANDBOX_SIGNATURE_HEADER } from '../src/adapters/sandbox'
import { createPartnerBundle } from '../src/adapters/partner-template'
import { activeProviders, providersByName } from '../src/adapters/registry'
import { ProviderNotConfiguredError } from '../src/domain/ports/errors'
import { runProviderContract } from './contracts/providerContract'
import { Client, testDeps } from './helpers'

const sign = async (body: string) => ({ [SANDBOX_SIGNATURE_HEADER]: await signSandboxPayload(env.SANDBOX_WEBHOOK_SECRET, body, Math.floor(Date.now() / 1000)) })
const webhookBody = async (externalRef: string, clientReference: string, amount: number) =>
  JSON.stringify({
    id: `evt_${externalRef}_settled`,
    type: 'payment.settled',
    created: Math.floor(Date.now() / 1000),
    data: { externalRef, clientReference, amount, currency: 'GBP' },
  })

/** Notifications are stored against a real user row. */
const realUser = async () => {
  const c = new Client()
  await c.signup()
  return c.userId
}

runProviderContract('sandbox (instant settlement)', () => createSandboxBundle(testDeps()), { signWebhook: sign, webhookBody, userId: realUser })
runProviderContract('sandbox (webhook settlement)', () => createSandboxBundle(testDeps({ SANDBOX_SETTLEMENT: 'webhook' })), {
  signWebhook: sign,
  webhookBody,
  userId: realUser,
})

describe('provider selection', () => {
  it('MONEY_PROVIDER picks the adapter set; unknown names are refused', () => {
    expect(activeProviders(testDeps()).name).toBe('sandbox')
    expect(activeProviders(testDeps({ MONEY_PROVIDER: 'partner' })).name).toBe('partner')
    expect(providersByName(testDeps(), 'sandbox').name).toBe('sandbox')
    expect(() => providersByName(testDeps(), 'acme')).toThrow()
  })

  it('the partner template refuses to run until it is implemented and configured', async () => {
    const partner = createPartnerBundle(env)
    expect(() => partner.assertConfigured()).toThrow(ProviderNotConfiguredError)
    await expect(
      partner.payments.createCollection({ clientReference: 'p', userId: 'u', amount: 1, currency: 'GBP', idempotencyKey: 'k' }),
    ).rejects.toBeInstanceOf(ProviderNotConfiguredError)
  })

  it('in partner mode money endpoints fail safe with 503 and write nothing', async () => {
    const c = new Client()
    await c.onboard()
    const before = await c.state()
    const p = new Client({ MONEY_PROVIDER: 'partner' })
    p.token = c.token
    const r = await p.money('/v1/me/wallet/deposits', { amount: 1000, currency: 'GBP' })
    expect(r.status).toBe(503)
    expect(r.json.error.code).toBe('provider_unavailable')
    const after = await c.state()
    expect(after.balances).toEqual(before.balances)
    expect(after.pendingPayments).toHaveLength(0)
    const payments = await env.DB.prepare('SELECT COUNT(*) c FROM payments WHERE user_id = ?').bind(c.userId).first<number>('c')
    expect(payments).toBe(0)
  })
})
