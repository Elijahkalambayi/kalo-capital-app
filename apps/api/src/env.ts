/**
 * Worker bindings and configuration. Secrets (JWT_SECRET, ADMIN_TOKEN,
 * SANDBOX_WEBHOOK_SECRET, PARTNER_*) are set with `wrangler secret put` in
 * production and in `.dev.vars` locally; they are never committed.
 */
export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

export interface Env {
  DB: D1Database
  /** Native rate limiters (wrangler `ratelimits`). Optional: an in-memory fallback is used when absent. */
  RL_AUTH?: RateLimitBinding
  RL_API?: RateLimitBinding

  ENVIRONMENT?: string
  /** Which money adapter set is active: `sandbox` (test money) or `partner` (regulated partner, see docs/PARTNER_INTEGRATION.md). */
  MONEY_PROVIDER?: string
  /** Sandbox only: `instant` settles payments in the provider response, `webhook` settles them via a signed webhook. */
  SANDBOX_SETTLEMENT?: string
  /** Comma-separated list of browser origins allowed by CORS. */
  CORS_ORIGINS?: string
  PBKDF2_ITERATIONS?: string
  ACCESS_TOKEN_TTL_SECONDS?: string
  REFRESH_TOKEN_TTL_DAYS?: string

  JWT_SECRET?: string
  ADMIN_TOKEN?: string
  SANDBOX_WEBHOOK_SECRET?: string
  IP_HASH_SALT?: string

  PARTNER_API_BASE_URL?: string
  PARTNER_API_KEY?: string
  PARTNER_WEBHOOK_SECRET?: string

  /** Optional LLM keys for the Learn Money Coach. When absent, a deterministic guide answers. */
  XAI_API_KEY?: string
  OPENAI_API_KEY?: string
  XAI_MODEL?: string
  OPENAI_MODEL?: string
}

export interface AuthContext {
  userId: string
  sessionId: string
}

export interface Vars {
  requestId: string
  auth: AuthContext
  ipHash: string
}

export type AppEnv = { Bindings: Env; Variables: Vars }

export type MoneyProviderMode = 'sandbox' | 'partner'

export function moneyProviderMode(env: Env): MoneyProviderMode {
  return env.MONEY_PROVIDER === 'partner' ? 'partner' : 'sandbox'
}

export function intVar(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = raw === undefined ? NaN : Number.parseInt(raw, 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}
