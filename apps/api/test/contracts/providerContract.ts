/**
 * Adapter contract suite.
 *
 * Every ProviderBundle (the sandbox today, a regulated partner tomorrow) must
 * pass these behavioural checks. To certify a new adapter, call
 * `runProviderContract` with a factory that returns it pointed at the
 * partner's own sandbox environment — see docs/PARTNER_INTEGRATION.md.
 */
import { describe, expect, it } from 'vitest'
import type { ProviderBundle } from '../../src/domain/ports'
import { WebhookVerificationError } from '../../src/domain/ports/errors'
import { uniq } from '../helpers'

export interface ContractOptions {
  /** Produce headers that make `parseWebhook` accept `body`. */
  signWebhook: (body: string) => Promise<Record<string, string>>
  /** Build a provider-shaped webhook body for a payment the adapter created. */
  webhookBody: (externalRef: string, clientReference: string, amount: number) => Promise<string>
  /** An existing customer id in the system under test. */
  userId: () => Promise<string>
}

export function runProviderContract(label: string, makeBundle: () => ProviderBundle, opts: ContractOptions) {
  describe(`provider contract: ${label}`, () => {
    const instruction = () => ({ clientReference: uniq('pay'), userId: uniq('usr'), amount: 1234, currency: 'GBP' as const, idempotencyKey: uniq('idem') })

    it('is configured', () => {
      expect(() => makeBundle().assertConfigured()).not.toThrow()
    })

    it('collections are idempotent on the key and report a known status', async () => {
      const p = makeBundle().payments
      const input = instruction()
      const a = await p.createCollection(input)
      const b = await p.createCollection(input)
      expect(b.externalRef).toBe(a.externalRef)
      expect(['processing', 'settled', 'failed']).toContain(a.status)
      expect(a.externalRef.length).toBeGreaterThan(0)
    })

    it('payouts are idempotent and distinct keys create distinct payments', async () => {
      const p = makeBundle().payments
      const one = instruction()
      const a = await p.createPayout(one)
      const again = await p.createPayout(one)
      const other = await p.createPayout(instruction())
      expect(again.externalRef).toBe(a.externalRef)
      expect(other.externalRef).not.toBe(a.externalRef)
    })

    it('getPayment and listTransactions return integer minor units and our reference', async () => {
      const p = makeBundle().payments
      const input = instruction()
      const since = Date.now() - 1000
      const created = await p.createCollection(input)
      const line = await p.getPayment(created.externalRef)
      expect(line).not.toBeNull()
      expect(line!.clientReference).toBe(input.clientReference)
      expect(line!.amount).toBe(1234)
      expect(Number.isInteger(line!.amount)).toBe(true)
      expect(line!.direction).toBe('inbound')
      const listed = await p.listTransactions({ since, currency: 'GBP' })
      expect(listed.map((l) => l.externalRef)).toContain(created.externalRef)
      expect(await p.getPayment('does-not-exist')).toBeNull()
    })

    it('parseWebhook verifies signatures and normalises events', async () => {
      const p = makeBundle().payments
      const input = instruction()
      const created = await p.createCollection(input)
      const body = await opts.webhookBody(created.externalRef, input.clientReference, input.amount)
      const events = await p.parseWebhook(new Headers(await opts.signWebhook(body)), body)
      expect(events.length).toBeGreaterThan(0)
      expect(events[0]!.externalRef).toBe(created.externalRef)
      expect(events[0]!.eventId).toBeTruthy()
      expect(events[0]!.type).toMatch(/^payment\./)
      await expect(p.parseWebhook(new Headers(), body)).rejects.toBeInstanceOf(WebhookVerificationError)
    })

    it('accounts, KYC, lending, investments and notifications honour idempotency keys', async () => {
      const b = makeBundle()
      const userId = await opts.userId()
      const key = uniq('k')
      const acct = await b.accounts.openAccount({ userId: 'u1', currency: 'GBP', name: 'Test', idempotencyKey: key })
      expect((await b.accounts.openAccount({ userId: 'u1', currency: 'GBP', name: 'Test', idempotencyKey: key })).externalAccountId).toBe(
        acct.externalAccountId,
      )
      expect(Number.isInteger(await b.accounts.getSafeguardedBalance('GBP'))).toBe(true)

      const idKey = uniq('kyc')
      const v1 = await b.kyc.verifyIdentity({ userId: 'u1', legalName: 'Ada Lovelace', idempotencyKey: idKey })
      const v2 = await b.kyc.verifyIdentity({ userId: 'u1', legalName: 'Ada Lovelace', idempotencyKey: idKey })
      expect(v2.reference).toBe(v1.reference)
      expect(['passed', 'review', 'rejected']).toContain(v1.status)

      const ddKey = uniq('dd')
      const d1 = await b.lending.originateDrawdown({
        drawdownId: 'dd1',
        userId: 'u1',
        principal: 5000,
        currency: 'GBP',
        term: 3,
        aprBps: 1990,
        idempotencyKey: ddKey,
      })
      const d2 = await b.lending.originateDrawdown({
        drawdownId: 'dd1',
        userId: 'u1',
        principal: 5000,
        currency: 'GBP',
        term: 3,
        aprBps: 1990,
        idempotencyKey: ddKey,
      })
      expect(d2.reference).toBe(d1.reference)

      const invKey = uniq('inv')
      const o1 = await b.investments.placeOrder({ investmentId: 'i1', userId: 'u1', opportunityId: 'o1', amount: 100, currency: 'GBP', idempotencyKey: invKey })
      const o2 = await b.investments.placeOrder({ investmentId: 'i1', userId: 'u1', opportunityId: 'o1', amount: 100, currency: 'GBP', idempotencyKey: invKey })
      expect(o2.reference).toBe(o1.reference)

      const n = await b.notifications.send({ userId, channel: 'in_app', template: 't', title: 'Hi', body: 'Hello', idempotencyKey: uniq('n') })
      expect(n.reference).toBeTruthy()
    })
  })
}
