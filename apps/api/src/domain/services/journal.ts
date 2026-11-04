import type { Currency } from '@kalo/shared'
import type { ActivityKind } from '@kalo/shared'
import type { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'

/**
 * Person-facing activity feed (not the ledger - the ledger is the journal).
 * `seq` keeps rows written in the same millisecond in insertion order.
 */
export class ActivityWriter {
  private seq = 0
  constructor(
    private readonly batch: Batch,
    private readonly userId: string,
    private readonly now: number,
    private readonly currency: Currency,
  ) {}

  add(month: number, kind: ActivityKind, title: string, detail: string | null, amount: number | null = null, entryId: string | null = null) {
    this.batch.add(
      `INSERT INTO activity (id, user_id, sim_month, kind, title, detail, amount, currency, entry_id, created_at, seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('act'),
      this.userId,
      month,
      kind,
      title,
      detail,
      amount,
      this.currency,
      entryId,
      this.now,
      this.seq++,
    )
  }
}

export interface AuditSpec {
  actorType: 'user' | 'system' | 'admin' | 'provider' | 'anonymous'
  actorId?: string | null
  action: string
  target?: string | null
  requestId?: string | null
  ipHash?: string | null
  detail?: Record<string, unknown> | null
  now: number
}

/** Append-only audit trail (UPDATE/DELETE are blocked by triggers). Never store secrets or raw IPs. */
export function audit(batch: Batch, spec: AuditSpec): void {
  batch.add(
    'INSERT INTO audit_log (at, actor_type, actor_id, action, target, request_id, ip_hash, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    spec.now,
    spec.actorType,
    spec.actorId ?? null,
    spec.action,
    spec.target ?? null,
    spec.requestId ?? null,
    spec.ipHash ?? null,
    spec.detail ? JSON.stringify(spec.detail) : null,
  )
}
