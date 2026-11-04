import type { Deps } from '../../domain/deps'

/** Magic values that let testers trigger provider behaviour deliberately. Documented in README. */
export const SANDBOX_MAGIC = {
  /** Deposits or withdrawals of exactly £13.13 are declined by the provider. */
  declineAmount: 1313,
  /** £66.66 makes the provider "time out" once, exercising outbox retry with backoff. */
  flakyAmount: 6666,
  /** Legal names containing this word fail the simulated identity check. */
  kycRejectWord: 'reject',
  /** Names containing this phrase produce a simulated AML screening hit. */
  amlHitPhrase: 'sanction test',
} as const

export type SandboxContext = Deps

export function sandboxSettlementMode(deps: Deps): 'instant' | 'webhook' {
  return deps.env.SANDBOX_SETTLEMENT === 'webhook' ? 'webhook' : 'instant'
}
