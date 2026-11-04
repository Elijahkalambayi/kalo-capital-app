import type { ErrorCode } from '@kalo/shared'

const STATUS: Record<ErrorCode, number> = {
  validation_failed: 400,
  unauthorized: 401,
  session_expired: 401,
  invalid_credentials: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  email_taken: 409,
  payment_in_progress: 409,
  idempotency_key_required: 428,
  idempotency_key_reused: 422,
  insufficient_funds: 422,
  limit_exceeded: 422,
  invalid_state: 422,
  opportunity_unavailable: 422,
  payload_too_large: 413,
  rate_limited: 429,
  provider_unavailable: 503,
  internal_error: 500,
}

/** An error that is safe to show to the client. Anything else becomes `internal_error`. */
export class AppError extends Error {
  readonly status: number
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly options: { fields?: Record<string, string>; retryable?: boolean; status?: number } = {},
  ) {
    super(message)
    this.name = 'AppError'
    this.status = options.status ?? STATUS[code]
  }
}

export const notFound = (what: string) => new AppError('not_found', `${what} not found.`)
export const invalidState = (message: string) => new AppError('invalid_state', message)
export const insufficientFunds = (message = 'Not enough test money in your wallet.') => new AppError('insufficient_funds', message)
