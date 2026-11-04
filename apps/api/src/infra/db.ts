import { AppError } from '../http/errors'

/** Raised when an optimistic-concurrency check fails; the caller reloads and retries. */
export class ConcurrencyConflict extends Error {
  constructor() {
    super('concurrency_conflict')
    this.name = 'ConcurrencyConflict'
  }
}
/** A payment was already moved to another status by a concurrent writer. */
export class PaymentTransitionConflict extends Error {
  constructor() {
    super('payment_transition_conflict')
    this.name = 'PaymentTransitionConflict'
  }
}
/** Another request with the same idempotency key committed first. */
export class IdempotencyRace extends Error {
  constructor() {
    super('idempotency_race')
    this.name = 'IdempotencyRace'
  }
}
/** A ledger invariant was violated. This is always a bug, never user error. */
export class LedgerInvariantError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LedgerInvariantError'
  }
}

type Bindable = string | number | null

/**
 * An atomic unit of work. D1 executes `batch()` as a single SQLite
 * transaction: if any statement fails (a CHECK, UNIQUE or trigger RAISE),
 * every statement is rolled back. All money movement goes through this.
 */
export class Batch {
  private readonly statements: D1PreparedStatement[] = []
  constructor(readonly db: D1Database) {}

  add(sql: string, ...params: Bindable[]): this {
    this.statements.push(this.db.prepare(sql).bind(...params))
    return this
  }

  get size(): number {
    return this.statements.length
  }

  async commit(): Promise<D1Result[]> {
    if (this.statements.length === 0) return []
    try {
      return await this.db.batch(this.statements)
    } catch (err) {
      throw mapDbError(err)
    }
  }
}

/** Translate SQLite constraint failures (by constraint name) into domain errors. */
export function mapDbError(err: unknown): Error {
  const message = err instanceof Error ? `${err.message} ${String((err as { cause?: unknown }).cause ?? '')}` : String(err)
  if (message.includes('ck_user_version')) return new ConcurrencyConflict()
  if (message.includes('ck_payment_transition')) return new PaymentTransitionConflict()
  if (message.includes('idempotency_keys.') || message.includes('payments.idempotency_key')) return new IdempotencyRace()
  if (message.includes('ck_ledger_non_negative')) return new AppError('insufficient_funds', 'Not enough test money for that.')
  if (message.includes('ck_opportunity_not_overfunded'))
    return new AppError('opportunity_unavailable', 'That opportunity has just filled up or closed. Try a smaller amount or another one.')
  if (message.includes('users.email')) return new AppError('email_taken', 'An account with that email already exists. Try logging in.')
  if (message.includes('drawdowns.user_id')) return new AppError('invalid_state', 'You already have an active drawdown.')
  if (message.includes('ck_instalment_paid')) return new AppError('invalid_state', 'That instalment is already paid.')
  if (message.includes('ck_entry_balanced') || message.includes('ck_entry_min_postings') || message.includes('ledger_'))
    return new LedgerInvariantError(message)
  return err instanceof Error ? err : new Error(message)
}

/** Small random delay before retrying a conflicting transaction. */
export const jitter = (attempt: number) => new Promise((r) => setTimeout(r, 5 + Math.random() * 20 * (attempt + 1)))
