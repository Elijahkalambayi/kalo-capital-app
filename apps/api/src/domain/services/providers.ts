import { activeProviders } from '../../adapters/registry'
import { AppError } from '../../http/errors'
import type { Deps } from '../deps'
import type { ProviderBundle } from '../ports'
import { ProviderNotConfiguredError, ProviderRejectedError, ProviderUnavailableError } from '../ports/errors'

/**
 * The active provider bundle, verified to be configured BEFORE anything is
 * written. Selecting an unconfigured partner fails fast with a 503 and can
 * never leave half-written state.
 */
export function liveProviders(deps: Deps): ProviderBundle {
  const bundle = activeProviders(deps)
  try {
    bundle.assertConfigured()
  } catch (err) {
    if (err instanceof ProviderNotConfiguredError)
      throw new AppError('provider_unavailable', 'The money provider is not available right now. Nothing was changed.', { retryable: false })
    throw err
  }
  return bundle
}

/** Maps a synchronous provider call failure (one made before we write) to a client-safe error. */
export async function callProvider<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof ProviderUnavailableError)
      throw new AppError('provider_unavailable', 'The provider did not respond. Nothing was changed; please try again.', { retryable: true })
    if (err instanceof ProviderRejectedError) throw new AppError('invalid_state', err.message)
    if (err instanceof ProviderNotConfiguredError)
      throw new AppError('provider_unavailable', 'The money provider is not available right now. Nothing was changed.')
    throw err
  }
}
