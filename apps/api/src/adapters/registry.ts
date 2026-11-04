import type { Deps } from '../domain/deps'
import type { ProviderBundle } from '../domain/ports'
import { moneyProviderMode } from '../env'
import { createPartnerBundle } from './partner-template'
import { createSandboxBundle } from './sandbox'

/** Selects the adapter set from `MONEY_PROVIDER` (sandbox | partner). */
export function activeProviders(deps: Deps): ProviderBundle {
  return providersByName(deps, moneyProviderMode(deps.env))
}

/** Used for webhooks and for finishing work started under a provider (payments keep their provider). */
export function providersByName(deps: Deps, name: string): ProviderBundle {
  if (name === 'partner') return createPartnerBundle(deps.env)
  if (name === 'sandbox') return createSandboxBundle(deps)
  throw new Error(`Unknown provider ${name}`)
}

export const KNOWN_PROVIDERS = ['sandbox', 'partner'] as const
