import type { PaymentStatus } from '@kalo/shared'

/**
 * Payment lifecycle.
 *
 *   pending ──► processing ──► settled ──► reversed
 *      │             │
 *      └─────────────┴──► failed
 *
 * `pending`: recorded by us, not yet accepted by the provider.
 * `processing`: accepted by the provider, outcome not final.
 * `settled`: final success; the ledger reflects it.
 * `failed`: final failure; any reservation is released.
 * `reversed`: a settled payment was clawed back (e.g. recall/chargeback).
 */
export const PAYMENT_TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  pending: ['processing', 'settled', 'failed'],
  processing: ['settled', 'failed'],
  settled: ['reversed'],
  failed: [],
  reversed: [],
}

export const isFinal = (s: PaymentStatus) => PAYMENT_TRANSITIONS[s].length === 0 || s === 'settled'

export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to)
}

/** States from which `to` may be reached; used in the SQL compare-and-swap. */
export function sourcesOf(to: PaymentStatus): PaymentStatus[] {
  return (Object.keys(PAYMENT_TRANSITIONS) as PaymentStatus[]).filter((from) => PAYMENT_TRANSITIONS[from].includes(to))
}
