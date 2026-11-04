import type { Currency, MinorUnits } from '@kalo/shared'

/**
 * Ports: the only surface through which the domain talks to the outside
 * money world. Each regulated capability is a separate port so a partner can
 * be swapped one capability at a time (e.g. one BaaS for accounts + payments,
 * a different specialist for KYC).
 *
 * Rules every adapter must follow (checked by test/contracts):
 *  1. Idempotent: the same `idempotencyKey` returns the same outcome and never
 *     moves money twice, even across retries and process restarts.
 *  2. Amounts are integer minor units with an explicit currency.
 *  3. Our ids travel as `clientReference`; the provider's id comes back as
 *     `externalRef` and is stored on our records. Our ledger stays the source
 *     of truth; provider statements are reconciled against it.
 *  4. Transient failures throw ProviderUnavailableError; business rejections
 *     throw ProviderRejectedError or return a `failed` status.
 */

export type ProviderPaymentStatus = 'processing' | 'settled' | 'failed'

export interface PaymentInstruction {
  /** Our payment id. */
  clientReference: string
  userId: string
  amount: MinorUnits
  currency: Currency
  /** Stable across retries; adapters forward it as the provider's idempotency header. */
  idempotencyKey: string
}

export interface PaymentResult {
  externalRef: string
  status: ProviderPaymentStatus
  failureReason?: string
}

export interface StatementLine {
  externalRef: string
  clientReference: string
  direction: 'inbound' | 'outbound'
  amount: MinorUnits
  currency: Currency
  status: 'processing' | 'settled' | 'failed' | 'reversed'
}

export type WebhookEventType = 'payment.processing' | 'payment.settled' | 'payment.failed' | 'payment.reversed'

/** A verified, provider-neutral webhook event. */
export interface NormalizedWebhookEvent {
  eventId: string
  type: WebhookEventType
  externalRef: string
  clientReference?: string
  amount?: MinorUnits
  currency?: Currency
  reason?: string
  occurredAt: number
}

export interface PaymentsProvider {
  /** Pull money in (top-up). In production: e.g. an open-banking pay-in or card acquiring via the partner. */
  createCollection(input: PaymentInstruction): Promise<PaymentResult>
  /** Push money out to the person's nominated account. */
  createPayout(input: PaymentInstruction): Promise<PaymentResult>
  getPayment(externalRef: string): Promise<StatementLine | null>
  /** The provider's statement used by reconciliation. */
  listTransactions(options: { since: number; currency?: Currency }): Promise<StatementLine[]>
  /** Verifies the signature (throws WebhookVerificationError) and normalises events. */
  parseWebhook(headers: Headers, rawBody: string): Promise<NormalizedWebhookEvent[]>
}

/** Accounts / wallet: the regulated e-money or bank account that actually holds client money. */
export interface AccountsProvider {
  openAccount(input: {
    userId: string
    currency: Currency
    name: string
    idempotencyKey: string
  }): Promise<{ externalAccountId: string; status: 'open' | 'pending' }>
  closeAccount(input: { externalAccountId: string; idempotencyKey: string }): Promise<void>
  /** Total client money the provider says it holds for us in this currency (safeguarding reconciliation). */
  getSafeguardedBalance(currency: Currency): Promise<MinorUnits>
}

export type IdentityOutcome = 'passed' | 'review' | 'rejected'

export interface KycProvider {
  verifyIdentity(input: {
    userId: string
    legalName: string
    idempotencyKey: string
  }): Promise<{ status: IdentityOutcome; reference: string; reasons: string[] }>
  screenAml(input: { userId: string; name: string; idempotencyKey: string }): Promise<{ status: 'clear' | 'hit'; reference: string }>
}

export interface CreditAssessment {
  approved: boolean
  limit: MinorUnits
  aprBps: number
  reasons: string[]
}

/** Lending: in production the regulated lender makes (or confirms) the decision and books the loan. */
export interface LendingProvider {
  /** Receives our transparent Trust-Score decision; a partner may confirm, reduce or decline it. */
  assessApplication(input: {
    userId: string
    score: number
    internalDecision: CreditAssessment
    idempotencyKey: string
  }): Promise<CreditAssessment & { reference: string }>
  originateDrawdown(input: {
    drawdownId: string
    userId: string
    principal: MinorUnits
    currency: Currency
    term: number
    aprBps: number
    idempotencyKey: string
  }): Promise<{ reference: string }>
  recordRepayment(input: {
    drawdownId: string
    reference: string
    amount: MinorUnits
    currency: Currency
    idempotencyKey: string
  }): Promise<{ reference: string }>
}

/** Investments: the regulated P2P platform / nominee that holds loan parts. */
export interface InvestmentsProvider {
  placeOrder(input: {
    investmentId: string
    userId: string
    opportunityId: string
    amount: MinorUnits
    currency: Currency
    idempotencyKey: string
  }): Promise<{ reference: string }>
}

export interface NotificationsProvider {
  send(input: {
    userId: string
    channel: 'in_app' | 'email' | 'push'
    template: string
    title: string
    body: string
    idempotencyKey: string
  }): Promise<{ reference: string }>
}

/** A complete adapter set, selected by `MONEY_PROVIDER`. */
export interface ProviderBundle {
  /** Stored on payments/entries and used in ledger account ids (`external:<name>:GBP`). */
  name: 'sandbox' | 'partner'
  label: string
  /** Throws ProviderNotConfiguredError if credentials are missing. */
  assertConfigured(): void
  payments: PaymentsProvider
  accounts: AccountsProvider
  kyc: KycProvider
  lending: LendingProvider
  investments: InvestmentsProvider
  notifications: NotificationsProvider
}
