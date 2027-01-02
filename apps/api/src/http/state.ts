import type { StateDTO } from '@kalo/shared'
import { activeProviders } from '../adapters/registry'
import type { Deps } from '../domain/deps'
import { applyFamilySharesToEarnedPay, familySharesThisMonth } from '../domain/services/family'
import { loadPotStats } from '../domain/services/pot'
import { loadSnapshot } from '../domain/services/snapshot'
import { toStateDTO } from '../domain/services/stateView'
import { AppError } from './errors'

/** The person's full state document (balances derived from the ledger). */
export async function currentState(deps: Deps, userId: string): Promise<StateDTO> {
  const snap = await loadSnapshot(deps.db, userId, { full: true })
  if (!snap) throw new AppError('session_expired', 'Your account is no longer active. Please log in again.')
  const pot = await loadPotStats(deps.db, snap.user.currency)
  const state = toStateDTO(snap, activeProviders(deps), pot)
  if (snap.workLink) {
    const shares = await familySharesThisMonth(deps.db, userId, snap.user.sim_month)
    state.earnedPay = applyFamilySharesToEarnedPay(state.earnedPay, shares)
  }
  return state
}
