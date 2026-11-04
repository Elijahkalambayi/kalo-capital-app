/**
 * PartnerAdapterTemplate
 * ======================
 * Skeleton for plugging in an FCA-authorised partner (a BaaS / e-money
 * institution for accounts and payments, a regulated lender, a P2P platform
 * operator, a KYC vendor). Copy this folder to `adapters/<partner-name>/`,
 * implement each TODO, add the partner's sandbox credentials to `.dev.vars`,
 * run the adapter contract tests (`test/contracts`) against it, then set
 * `MONEY_PROVIDER=partner`.
 *
 * Step-by-step guide: docs/PARTNER_INTEGRATION.md.
 *
 * Until implemented, every method throws ProviderNotConfiguredError, and the
 * API answers money requests with 503 `provider_unavailable` BEFORE writing
 * anything, so selecting this adapter by accident can never corrupt the ledger.
 *
 * Invariants the implementation MUST keep (see domain/ports/index.ts):
 *  - forward `idempotencyKey` to the partner on every mutating call;
 *  - return the partner's id as `externalRef`/`reference` (we store it);
 *  - integer minor units + ISO currency on the wire;
 *  - throw ProviderUnavailableError for transient failures (the outbox retries),
 *    ProviderRejectedError for permanent ones.
 */
import type { Currency, MinorUnits } from '@kalo/shared'
import type { Env } from '../../env'
import type {
  AccountsProvider,
  CreditAssessment,
  InvestmentsProvider,
  KycProvider,
  LendingProvider,
  NormalizedWebhookEvent,
  NotificationsProvider,
  PaymentInstruction,
  PaymentResult,
  PaymentsProvider,
  ProviderBundle,
  StatementLine,
} from '../../domain/ports'
import { ProviderNotConfiguredError, WebhookVerificationError } from '../../domain/ports/errors'
import { hmacSha256Hex, timingSafeEqual } from '../../infra/crypto'
import { PartnerHttpClient } from './httpClient'

const todo = (what: string): never => {
  throw new ProviderNotConfiguredError(`PartnerAdapterTemplate: ${what} is not implemented yet. See docs/PARTNER_INTEGRATION.md.`)
}

export class PartnerPaymentsAdapter implements PaymentsProvider {
  constructor(
    private readonly http: PartnerHttpClient,
    private readonly webhookSecret: string | undefined,
  ) {}

  async createCollection(input: PaymentInstruction): Promise<PaymentResult> {
    // TODO(partner): create a pay-in (e.g. open-banking payment request) into the
    // customer's designated/safeguarded account.
    //   const res = await this.http.request<{ id: string; status: string }>('POST', '/v1/payins', {
    //     idempotencyKey: input.idempotencyKey,
    //     body: { amount: input.amount, currency: input.currency, reference: input.clientReference, customer: input.userId },
    //   })
    //   return { externalRef: res.id, status: mapStatus(res.status) }
    void this.http
    void input
    return todo('payments.createCollection')
  }

  async createPayout(input: PaymentInstruction): Promise<PaymentResult> {
    // TODO(partner): create a payout to the customer's verified nominated account
    // (Faster Payments in the UK, ACH/RTP later for the US). Confirmation of Payee
    // happens when the nominated account is added, not here.
    void input
    return todo('payments.createPayout')
  }

  async getPayment(externalRef: string): Promise<StatementLine | null> {
    // TODO(partner): GET the payment and map it to StatementLine.
    void externalRef
    return todo('payments.getPayment')
  }

  async listTransactions(options: { since: number; currency?: Currency }): Promise<StatementLine[]> {
    // TODO(partner): page through the partner's transaction/statement API
    // (or parse the daily statement file) from `since`. Used by reconciliation.
    void options
    return todo('payments.listTransactions')
  }

  async parseWebhook(headers: Headers, rawBody: string): Promise<NormalizedWebhookEvent[]> {
    // Generic HMAC verification. TODO(partner): replace the header name and the
    // signed-payload format with the partner's documented scheme (some use
    // asymmetric signatures - verify with crypto.subtle.verify and their public key).
    if (!this.webhookSecret) throw new WebhookVerificationError('PARTNER_WEBHOOK_SECRET is not configured.')
    const signature = headers.get('x-partner-signature') ?? ''
    const expected = await hmacSha256Hex(this.webhookSecret, rawBody)
    if (!timingSafeEqual(signature, expected)) throw new WebhookVerificationError('Signature mismatch.')
    // TODO(partner): map partner event types onto WebhookEventType:
    //   'payment.processing' | 'payment.settled' | 'payment.failed' | 'payment.reversed'
    return todo('payments.parseWebhook (event mapping)')
  }
}

export class PartnerAccountsAdapter implements AccountsProvider {
  async openAccount(input: {
    userId: string
    currency: Currency
    name: string
    idempotencyKey: string
  }): Promise<{ externalAccountId: string; status: 'open' | 'pending' }> {
    // TODO(partner): create the customer and their e-money/sub-account (virtual IBAN).
    // Usually requires a passed KYC reference from KycProvider.
    void input
    return todo('accounts.openAccount')
  }

  async closeAccount(input: { externalAccountId: string; idempotencyKey: string }): Promise<void> {
    // TODO(partner): close the account once its balance is zero.
    void input
    return todo('accounts.closeAccount')
  }

  async getSafeguardedBalance(currency: Currency): Promise<MinorUnits> {
    // TODO(partner): total client money held in the safeguarding account for this currency.
    void currency
    return todo('accounts.getSafeguardedBalance')
  }
}

export class PartnerKycAdapter implements KycProvider {
  async verifyIdentity(input: {
    userId: string
    legalName: string
    idempotencyKey: string
  }): Promise<{ status: 'passed' | 'review' | 'rejected'; reference: string; reasons: string[] }> {
    // TODO(partner): start a document + liveness check with the KYC vendor. Real
    // checks are asynchronous: return 'review' here and complete via webhook.
    void input
    return todo('kyc.verifyIdentity')
  }

  async screenAml(input: { userId: string; name: string; idempotencyKey: string }): Promise<{ status: 'clear' | 'hit'; reference: string }> {
    // TODO(partner): sanctions/PEP/adverse-media screening, plus ongoing monitoring subscription.
    void input
    return todo('kyc.screenAml')
  }
}

export class PartnerLendingAdapter implements LendingProvider {
  async assessApplication(input: {
    userId: string
    score: number
    internalDecision: CreditAssessment
    idempotencyKey: string
  }): Promise<CreditAssessment & { reference: string }> {
    // TODO(partner): send our transparent Trust-Score decision plus affordability data.
    // The regulated lender owns the final decision; respect a reduced limit or decline.
    void input
    return todo('lending.assessApplication')
  }

  async originateDrawdown(input: {
    drawdownId: string
    userId: string
    principal: MinorUnits
    currency: Currency
    term: number
    aprBps: number
    idempotencyKey: string
  }): Promise<{ reference: string }> {
    // TODO(partner): book the loan and disburse to the customer's account.
    void input
    return todo('lending.originateDrawdown')
  }

  async recordRepayment(input: {
    drawdownId: string
    reference: string
    amount: MinorUnits
    currency: Currency
    idempotencyKey: string
  }): Promise<{ reference: string }> {
    // TODO(partner): post the repayment against the loan.
    void input
    return todo('lending.recordRepayment')
  }
}

export class PartnerInvestmentsAdapter implements InvestmentsProvider {
  async placeOrder(input: {
    investmentId: string
    userId: string
    opportunityId: string
    amount: MinorUnits
    currency: Currency
    idempotencyKey: string
  }): Promise<{ reference: string }> {
    // TODO(partner): buy loan parts via the authorised P2P operator / nominee.
    void input
    return todo('investments.placeOrder')
  }
}

export class PartnerNotificationsAdapter implements NotificationsProvider {
  async send(input: {
    userId: string
    channel: 'in_app' | 'email' | 'push'
    template: string
    title: string
    body: string
    idempotencyKey: string
  }): Promise<{ reference: string }> {
    // TODO(partner): send through your email/push provider. Not a regulated capability.
    void input
    return todo('notifications.send')
  }
}

export function createPartnerBundle(env: Env): ProviderBundle {
  const http = new PartnerHttpClient({ baseUrl: env.PARTNER_API_BASE_URL ?? 'https://partner.invalid', apiKey: env.PARTNER_API_KEY ?? '' })
  return {
    name: 'partner',
    label: 'Regulated partner (template - not implemented)',
    assertConfigured() {
      const missing = (['PARTNER_API_BASE_URL', 'PARTNER_API_KEY', 'PARTNER_WEBHOOK_SECRET'] as const).filter((k) => !env[k])
      if (missing.length) throw new ProviderNotConfiguredError(`Partner adapter selected but ${missing.join(', ')} not set.`)
      // TODO(partner): remove this line once every method above is implemented and contract-tested.
      throw new ProviderNotConfiguredError('Partner adapter is a template and has not been implemented yet.')
    },
    payments: new PartnerPaymentsAdapter(http, env.PARTNER_WEBHOOK_SECRET),
    accounts: new PartnerAccountsAdapter(),
    kyc: new PartnerKycAdapter(),
    lending: new PartnerLendingAdapter(),
    investments: new PartnerInvestmentsAdapter(),
    notifications: new PartnerNotificationsAdapter(),
  }
}
