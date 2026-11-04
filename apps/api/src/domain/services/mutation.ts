import { Batch, ConcurrencyConflict, jitter } from '../../infra/db'
import { AppError } from '../../http/errors'
import type { Deps } from '../deps'
import type { UserSnapshot } from './snapshot'
import { loadSnapshot } from './snapshot'

export interface IdempotencyContext {
  key: string
  method: string
  path: string
  requestHash: string
}

export interface RequestMeta {
  requestId: string
  ipHash: string
}

export interface MutationOutcome<R> {
  result: R
  message: string
  /** HTTP status to return (and replay). Defaults to 200. */
  status?: number
  /** Work to run after a successful commit (e.g. dispatching outbox messages). */
  after?: () => Promise<void>
}

const MAX_ATTEMPTS = 4

/**
 * Runs one state-changing operation for a person with optimistic concurrency.
 *
 *  1. Load a consistent snapshot (one read batch).
 *  2. `build` validates against the snapshot and appends writes to a batch.
 *  3. The batch starts with a compare-and-swap on users.version. If another
 *     request committed in between, the CAS sets version to -1, the
 *     ck_user_version CHECK fails and SQLite rolls back the WHOLE batch.
 *  4. On conflict, reload and retry (decisions are re-made on fresh data).
 *
 * The idempotency record is written in the same batch, so a replayed request
 * can never repeat an effect that already happened.
 */
export async function runUserMutation<R>(
  deps: Deps,
  userId: string,
  idem: IdempotencyContext | null,
  build: (snap: UserSnapshot, batch: Batch, now: number) => Promise<MutationOutcome<R>> | MutationOutcome<R>,
): Promise<MutationOutcome<R>> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const snap = await loadSnapshot(deps.db, userId, { full: false })
    if (!snap) throw new AppError('unauthorized', 'Your account was not found. Please log in again.')
    const now = deps.now()
    const batch = new Batch(deps.db)
    batch.add('UPDATE users SET version = CASE WHEN version = ? THEN version + 1 ELSE -1 END, updated_at = ? WHERE id = ?', snap.user.version, now, userId)
    const outcome = await build(snap, batch, now)
    if (idem) recordIdempotency(batch, userId, idem, outcome, now)
    try {
      await batch.commit()
    } catch (err) {
      if (err instanceof ConcurrencyConflict && attempt < MAX_ATTEMPTS - 1) {
        await jitter(attempt)
        continue
      }
      if (err instanceof ConcurrencyConflict)
        throw new AppError('conflict', 'Your account was busy with another change. Please try again.', { retryable: true })
      throw err
    }
    if (outcome.after) await outcome.after()
    return outcome
  }
  throw new AppError('conflict', 'Please try again.', { retryable: true })
}

export function recordIdempotency(
  batch: Batch,
  userId: string,
  idem: IdempotencyContext,
  outcome: { result: unknown; message: string; status?: number },
  now: number,
) {
  batch.add(
    `INSERT INTO idempotency_keys (user_id, key, method, path, request_hash, status_code, response_body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    idem.key,
    idem.method,
    idem.path,
    idem.requestHash,
    outcome.status ?? 200,
    JSON.stringify({ result: outcome.result, message: outcome.message }),
    now,
  )
}

export interface StoredIdempotency {
  request_hash: string
  status_code: number
  response_body: string
  method: string
  path: string
}

export async function findIdempotency(db: D1Database, userId: string, key: string): Promise<StoredIdempotency | null> {
  return db
    .prepare('SELECT request_hash, status_code, response_body, method, path FROM idempotency_keys WHERE user_id = ? AND key = ?')
    .bind(userId, key)
    .first<StoredIdempotency>()
}
