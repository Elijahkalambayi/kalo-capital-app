import type { Currency, MinorUnits } from '@kalo/shared'
import { sha256Hex } from '../../infra/crypto'
import { newId } from '../../infra/ids'
import type { AccountsProvider, CreditAssessment, InvestmentsProvider, KycProvider, LendingProvider, NotificationsProvider } from '../../domain/ports'
import { SANDBOX_MAGIC, type SandboxContext } from './context'

/** Deterministic reference so repeated calls with one idempotency key return the same id. */
async function ref(prefix: string, key: string): Promise<string> {
  return `${prefix}_${(await sha256Hex(key)).slice(0, 20)}`
}

async function recordProviderTxn(ctx: SandboxContext, id: string, key: string, kind: string, amount: number, currency: string, clientReference: string) {
  const now = ctx.now()
  await ctx.db
    .prepare(
      `INSERT OR IGNORE INTO sandbox_provider_transactions (id, idempotency_key, kind, amount, currency, status, client_reference, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'settled', ?, ?, ?)`,
    )
    .bind(id, key, kind, amount, currency, clientReference, now, now)
    .run()
}

export class SandboxAccountsProvider implements AccountsProvider {
  constructor(private readonly ctx: SandboxContext) {}

  async openAccount(input: { userId: string; currency: Currency; idempotencyKey: string }) {
    return { externalAccountId: await ref('sbx_acc', `${input.userId}:${input.currency}`), status: 'open' as const }
  }

  async closeAccount(): Promise<void> {
    // Sandbox accounts hold no state beyond the provider book; nothing to close.
  }

  /** Net client money the sandbox "bank" holds: settled collections minus settled payouts. */
  async getSafeguardedBalance(currency: Currency): Promise<MinorUnits> {
    const row = await this.ctx.db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN kind = 'collection' AND status = 'settled' THEN amount
                                  WHEN kind = 'payout' AND status = 'settled' THEN -amount ELSE 0 END), 0) AS held
         FROM sandbox_provider_transactions WHERE currency = ?`,
      )
      .bind(currency)
      .first<{ held: number }>()
    return row?.held ?? 0
  }
}

export class SandboxKycProvider implements KycProvider {
  async verifyIdentity(input: { userId: string; legalName: string; idempotencyKey: string }) {
    const reference = await ref('sbx_kyc', input.idempotencyKey)
    if (input.legalName.toLowerCase().includes(SANDBOX_MAGIC.kycRejectWord))
      return { status: 'rejected' as const, reference, reasons: ['Simulated: the name did not match the (pretend) document.'] }
    return { status: 'passed' as const, reference, reasons: ['Simulated document and selfie check passed.'] }
  }

  async screenAml(input: { userId: string; name: string; idempotencyKey: string }) {
    const reference = await ref('sbx_aml', input.idempotencyKey)
    return { status: input.name.toLowerCase().includes(SANDBOX_MAGIC.amlHitPhrase) ? ('hit' as const) : ('clear' as const), reference }
  }
}

export class SandboxLendingProvider implements LendingProvider {
  constructor(private readonly ctx: SandboxContext) {}

  /** The sandbox lender accepts our transparent internal decision unchanged. */
  async assessApplication(input: { userId: string; internalDecision: CreditAssessment; idempotencyKey: string }) {
    return { ...input.internalDecision, reference: await ref('sbx_app', input.idempotencyKey) }
  }

  async originateDrawdown(input: { drawdownId: string; principal: MinorUnits; currency: Currency; idempotencyKey: string }) {
    const reference = await ref('sbx_loan', input.idempotencyKey)
    await recordProviderTxn(this.ctx, reference, input.idempotencyKey, 'drawdown', input.principal, input.currency, input.drawdownId)
    return { reference }
  }

  async recordRepayment(input: { drawdownId: string; amount: MinorUnits; currency: Currency; idempotencyKey: string }) {
    const reference = await ref('sbx_rpy', input.idempotencyKey)
    await recordProviderTxn(this.ctx, reference, input.idempotencyKey, 'repayment', input.amount, input.currency, input.drawdownId)
    return { reference }
  }
}

export class SandboxInvestmentsProvider implements InvestmentsProvider {
  constructor(private readonly ctx: SandboxContext) {}

  async placeOrder(input: { investmentId: string; amount: MinorUnits; currency: Currency; idempotencyKey: string }) {
    const reference = await ref('sbx_ord', input.idempotencyKey)
    await recordProviderTxn(this.ctx, reference, input.idempotencyKey, 'investment', input.amount, input.currency, input.investmentId)
    return { reference }
  }
}

/** Stores notifications in-app (the `notifications` table). A partner would send email/push. */
export class SandboxNotificationsProvider implements NotificationsProvider {
  constructor(private readonly ctx: SandboxContext) {}

  async send(input: { userId: string; channel: string; template: string; title: string; body: string; idempotencyKey: string }) {
    const id = newId('ntf')
    await this.ctx.db
      .prepare(
        `INSERT OR IGNORE INTO notifications (id, user_id, channel, template, title, body, idempotency_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, input.userId, input.channel, input.template, input.title, input.body, input.idempotencyKey, this.ctx.now())
      .run()
    const row = await this.ctx.db.prepare('SELECT id FROM notifications WHERE idempotency_key = ?').bind(input.idempotencyKey).first<{ id: string }>()
    return { reference: row?.id ?? id }
  }
}
