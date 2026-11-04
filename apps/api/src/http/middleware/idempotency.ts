import type { Context } from 'hono'
import type { MutationResponse } from '@kalo/shared'
import { makeDeps } from '../../domain/deps'
import type { Deps } from '../../domain/deps'
import { dispatchDue } from '../../domain/outbox/dispatcher'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from '../../domain/services/mutation'
import { findIdempotency } from '../../domain/services/mutation'
import { currentState } from '../state'
import type { AppEnv } from '../../env'
import { canonicalJson, sha256Hex } from '../../infra/crypto'
import { IdempotencyRace } from '../../infra/db'
import { AppError } from '../errors'

const KEY = /^[A-Za-z0-9_.:-]{8,128}$/

export function deps(c: Context<AppEnv>): Deps {
  let ctx: { waitUntil(p: Promise<unknown>): void } | undefined
  try {
    ctx = c.executionCtx
  } catch {
    ctx = undefined // e.g. app.request() in unit tests
  }
  return makeDeps(c.env, ctx)
}

export function meta(c: Context<AppEnv>): RequestMeta {
  return { requestId: c.get('requestId'), ipHash: c.get('ipHash') }
}

interface MutationOptions {
  /** Money-moving endpoints refuse to run without a key. */
  required: boolean
  /** Re-derive a replayed result from live data (e.g. a payment's current status). */
  refresh?: (d: Deps, stored: { result: unknown; message: string }) => Promise<{ result: unknown; message: string; status?: number }>
}

/**
 * Wraps a state-changing handler with idempotency:
 *  - `Idempotency-Key` header (required for money movement).
 *  - Same key + same request -> the original result is replayed (header
 *    `Idempotent-Replayed: true`) with CURRENT state. Nothing runs twice.
 *  - Same key + different request -> 422 idempotency_key_reused.
 *  - Two concurrent first attempts: only one commits (UNIQUE in the same
 *    transaction as the effect); the loser replays the winner.
 * Then responds `{ result, message, state }` and dispatches outbox work after the response.
 */
export async function mutate<R>(
  c: Context<AppEnv>,
  body: unknown,
  options: MutationOptions,
  run: (d: Deps, idem: IdempotencyContext | null) => Promise<MutationOutcome<R>>,
): Promise<Response> {
  const d = deps(c)
  const userId = c.get('auth').userId
  const header = c.req.header('Idempotency-Key')
  if (header !== undefined && !KEY.test(header))
    throw new AppError('validation_failed', 'Idempotency-Key must be 8-128 letters, digits or _ . : -', { fields: { 'Idempotency-Key': 'Invalid format.' } })
  if (!header && options.required) throw new AppError('idempotency_key_required', 'This request needs an Idempotency-Key header.')
  const path = new URL(c.req.url).pathname
  const idem: IdempotencyContext | null = header
    ? { key: header, method: c.req.method, path, requestHash: await sha256Hex(`${c.req.method} ${path} ${canonicalJson(body ?? {})}`) }
    : null

  const replay = async (): Promise<Response | null> => {
    if (!idem) return null
    const stored = await findIdempotency(d.db, userId, idem.key)
    if (!stored) return null
    if (stored.request_hash !== idem.requestHash) throw new AppError('idempotency_key_reused', 'This Idempotency-Key was already used for a different request.')
    let saved = JSON.parse(stored.response_body) as { result: unknown; message: string; status?: number }
    if (options.refresh) saved = await options.refresh(d, saved)
    c.header('Idempotent-Replayed', 'true')
    return respond(c, d, userId, saved, saved.status ?? stored.status_code)
  }

  const early = await replay()
  if (early) return early
  let outcome: MutationOutcome<R>
  try {
    outcome = await run(d, idem)
  } catch (err) {
    if (err instanceof IdempotencyRace) {
      const late = await replay()
      if (late) return late
    }
    throw err
  }
  return respond(c, d, userId, outcome, outcome.status ?? 200)
}

async function respond(c: Context<AppEnv>, d: Deps, userId: string, outcome: { result: unknown; message: string }, status: number) {
  // Deliver outbox work (provider calls, notifications) without delaying the response.
  const work = dispatchDue(d, 10).catch((err) => console.log(JSON.stringify({ level: 'error', msg: 'outbox_dispatch_failed', error: String(err) })))
  if (d.defer) d.defer(work)
  else await work
  const body: MutationResponse<unknown> = { result: outcome.result, message: outcome.message, state: await currentState(d, userId) }
  return c.json(body, status as 200)
}
