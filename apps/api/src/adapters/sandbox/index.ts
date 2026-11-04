import type { ProviderBundle } from '../../domain/ports'
import type { SandboxContext } from './context'
import { SandboxPaymentsProvider } from './payments'
import { SandboxAccountsProvider, SandboxInvestmentsProvider, SandboxKycProvider, SandboxLendingProvider, SandboxNotificationsProvider } from './others'

/** The TestMoney adapter set. No real money, bank or card is ever involved. */
export function createSandboxBundle(ctx: SandboxContext): ProviderBundle {
  return {
    name: 'sandbox',
    label: 'Sandbox (test money)',
    assertConfigured() {
      // The sandbox needs no credentials. Webhooks additionally need SANDBOX_WEBHOOK_SECRET.
    },
    payments: new SandboxPaymentsProvider(ctx),
    accounts: new SandboxAccountsProvider(ctx),
    kyc: new SandboxKycProvider(),
    lending: new SandboxLendingProvider(ctx),
    investments: new SandboxInvestmentsProvider(ctx),
    notifications: new SandboxNotificationsProvider(ctx),
  }
}

export { SANDBOX_MAGIC } from './context'
export { sandboxProviderEvent } from './payments'
export { signSandboxPayload, SANDBOX_SIGNATURE_HEADER } from './webhookSignature'
