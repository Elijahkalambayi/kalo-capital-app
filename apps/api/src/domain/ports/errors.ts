/**
 * Errors every adapter must use so the domain can react consistently:
 *  - ProviderUnavailableError: transient (timeouts, 5xx, rate limits). The outbox retries with backoff.
 *  - ProviderRejectedError: permanent business rejection. No retry; the operation fails.
 *  - ProviderNotConfiguredError: adapter selected but credentials/config missing. Fail fast.
 *  - WebhookVerificationError: signature/timestamp invalid. Respond 401, never process.
 */
export class ProviderUnavailableError extends Error {
  constructor(message = 'Provider temporarily unavailable.') {
    super(message)
    this.name = 'ProviderUnavailableError'
  }
}
export class ProviderRejectedError extends Error {
  constructor(
    message: string,
    readonly reasonCode = 'rejected',
  ) {
    super(message)
    this.name = 'ProviderRejectedError'
  }
}
export class ProviderNotConfiguredError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderNotConfiguredError'
  }
}
export class WebhookVerificationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WebhookVerificationError'
  }
}
