import type {
  Currency,
  FamilyAcceptBody,
  FamilyCreateBody,
  FamilyDTO,
  FamilyFreezeBody,
  FamilyInviteBody,
  FamilyLimitBody,
  FamilyMemberDTO,
  FamilyNoticeDTO,
  FamilyPendingInviteDTO,
  FamilyRole,
  FamilyShareBody,
  FamilySpendBody,
} from '@kalo/shared'
import { DEMO_HOURLY_RATE, DEMO_SIM_DAY, FAMILY_WEEK_MS, earnedWages, familyAvailableToMember, familyShareAmount, formatMoney } from '@kalo/shared'
import { AppError, invalidState, notFound } from '../../http/errors'
import { Batch } from '../../infra/db'
import { ConcurrencyConflict, jitter } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { recordIdempotency } from './mutation'
import { loadPotStats } from './pot'
import type { UserSnapshot } from './snapshot'
import { loadSnapshot } from './snapshot'

/**
 * Family Pot (prototype, test money only).
 *
 * Money flow, all on the double-entry ledger:
 *  - Shift finished by an earner with an active share: the share moves from the
 *    Kalo Pot into the family pot account, and the earner owes it at payday
 *    (same shape as an Anytime Pay draw, with no fee).
 *  - Member card spend: family pot -> system:family_spend.
 *  - Payday: the earner's family share is settled like a draw.
 */

export const familyAccount = (potId: string, currency: Currency) => 'family:' + potId + ':' + currency

interface PotRow {
  id: string
  name: string
  currency: Currency
  created_by: string
  status: 'active' | 'closed'
  version: number
  created_at: number
}

interface MemberRow {
  id: string
  pot_id: string
  user_id: string
  role: FamilyRole
  display_name: string
  status: 'active' | 'frozen' | 'removed'
  share_percent: number
  share_paused: number
  weekly_limit: number
  joined_at: number
}

type Membership = MemberRow & { pot_version: number }

interface InviteRow {
  id: string
  pot_id: string
  contact: string
  contact_kind: 'email' | 'phone'
  role: FamilyRole
  code: string
  status: 'pending' | 'accepted' | 'cancelled'
  invited_by: string
  accepted_by: string | null
  created_at: number
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function newInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  let out = ''
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length]
  return 'FAM-' + out
}

function normaliseCode(code: string): string {
  const c = code.trim().toUpperCase().replace(/\s+/g, '')
  if (c.startsWith('FAM-')) return c
  return 'FAM-' + c.replace(/^FAM/, '')
}

async function membershipOf(db: D1Database, userId: string): Promise<Membership | null> {
  return db
    .prepare(
      "SELECT m.*, p.version AS pot_version FROM family_members m JOIN family_pots p ON p.id = m.pot_id WHERE m.user_id = ? AND m.status <> 'removed' AND p.status = 'active' ORDER BY m.joined_at DESC LIMIT 1",
    )
    .bind(userId)
    .first<Membership>()
}

async function potById(db: D1Database, potId: string): Promise<PotRow | null> {
  return db.prepare('SELECT * FROM family_pots WHERE id = ?').bind(potId).first<PotRow>()
}

async function accountBalance(db: D1Database, id: string): Promise<number> {
  const row = await db.prepare('SELECT balance FROM ledger_accounts WHERE id = ?').bind(id).first<{ balance: number }>()
  return row?.balance ?? 0
}

async function spentSince(db: D1Database, memberId: string, since: number): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS n FROM family_spends WHERE member_id = ? AND created_at > ?')
    .bind(memberId, since)
    .first<{ n: number }>()
  return row?.n ?? 0
}

function addEvent(
  batch: Batch,
  e: {
    potId: string
    kind: string
    actorUserId?: string | null
    memberId?: string | null
    amount?: number | null
    sharePercent?: number | null
    shiftPay?: number | null
    simMonth?: number | null
    dayIndex?: number | null
    detail?: string | null
    entryId?: string | null
    now: number
  },
) {
  batch.add(
    'INSERT INTO family_events (id, pot_id, kind, actor_user_id, member_id, amount, share_percent, shift_pay, sim_month, day_index, detail, entry_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    newId('fev'),
    e.potId,
    e.kind,
    e.actorUserId ?? null,
    e.memberId ?? null,
    e.amount ?? null,
    e.sharePercent ?? null,
    e.shiftPay ?? null,
    e.simMonth ?? null,
    e.dayIndex ?? null,
    e.detail ?? null,
    e.entryId ?? null,
    e.now,
  )
}

/** Bumps the pot version, or fails the whole batch if someone else changed the pot first. */
function guardPot(batch: Batch, potId: string, version: number) {
  batch.add('UPDATE family_pots SET version = CASE WHEN version = ? THEN version + 1 ELSE -1 END WHERE id = ?', version, potId)
}

interface FamilyMutationCtx {
  snap: UserSnapshot
  batch: Batch
  now: number
  membership: Membership | null
}

/**
 * Like runUserMutation, but also compare-and-swaps the family pot version so
 * concurrent family changes (two spends, a spend and a freeze) serialise.
 */
async function runFamilyMutation<R>(
  deps: Deps,
  userId: string,
  idem: IdempotencyContext | null,
  build: (ctx: FamilyMutationCtx) => Promise<MutationOutcome<R>> | MutationOutcome<R>,
  options: { guardPot?: boolean } = {},
): Promise<MutationOutcome<R>> {
  const MAX_ATTEMPTS = 5
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const snap = await loadSnapshot(deps.db, userId, { full: false })
    if (!snap) throw new AppError('unauthorized', 'Your account was not found. Please log in again.')
    const membership = await membershipOf(deps.db, userId)
    const now = deps.now()
    const batch = new Batch(deps.db)
    batch.add('UPDATE users SET version = CASE WHEN version = ? THEN version + 1 ELSE -1 END, updated_at = ? WHERE id = ?', snap.user.version, now, userId)
    if (membership && options.guardPot !== false) guardPot(batch, membership.pot_id, membership.pot_version)
    const outcome = await build({ snap, batch, now, membership })
    if (idem) recordIdempotency(batch, userId, idem, outcome, now)
    try {
      await batch.commit()
    } catch (err) {
      const conflict = err instanceof ConcurrencyConflict || String(err).includes('ck_family_pot_version')
      if (conflict && attempt < MAX_ATTEMPTS - 1) {
        await jitter(attempt)
        continue
      }
      if (conflict) throw new AppError('conflict', 'The Family Pot was busy with another change. Please try again.', { retryable: true })
      throw err
    }
    return outcome
  }
  throw new AppError('conflict', 'Please try again.', { retryable: true })
}

function requireEarner(m: Membership | null): Membership {
  if (!m) throw invalidState('Create or join a Family Pot first.')
  if (m.role !== 'earner') throw new AppError('forbidden', 'Only an earner in this Family Pot can do that.')
  return m
}

async function targetMember(db: D1Database, potId: string, memberId: string): Promise<MemberRow> {
  const row = await db.prepare('SELECT * FROM family_members WHERE id = ? AND pot_id = ?').bind(memberId, potId).first<MemberRow>()
  if (!row || row.status === 'removed') throw notFound('Family member')
  return row
}

export async function createFamilyPot(deps: Deps, userId: string, body: FamilyCreateBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, ({ snap, batch, now, membership }): MutationOutcome<{ potId: string }> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish setup before starting a Family Pot.')
    if (membership) throw invalidState('You are already in a Family Pot.')
    const cur = snap.user.currency
    const potId = newId('fam')
    batch.add(
      'INSERT INTO family_pots (id, name, currency, created_by, status, version, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      potId,
      body.name,
      cur,
      userId,
      'active',
      now,
    )
    batch.add(
      'INSERT INTO ledger_accounts (id, owner_user_id, kind, currency, allow_negative, balance, created_at) VALUES (?, NULL, ?, ?, 0, 0, ?)',
      familyAccount(potId, cur),
      'family_pot',
      cur,
      now,
    )
    const memberId = newId('fmb')
    const name = snap.user.name || 'You'
    batch.add(
      "INSERT INTO family_members (id, pot_id, user_id, role, display_name, status, share_percent, share_paused, weekly_limit, joined_at) VALUES (?, ?, ?, 'earner', ?, 'active', 1, 0, 0, ?)",
      memberId,
      potId,
      userId,
      name,
      now,
    )
    addEvent(batch, { potId, kind: 'created', actorUserId: userId, memberId, detail: name + ' started ' + body.name + '.', now })
    audit(batch, { actorType: 'user', actorId: userId, action: 'family.create', target: potId, requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { potId }, message: body.name + ' is ready. Invite your family next.', status: 201 }
  })
}

export async function inviteToFamily(deps: Deps, userId: string, body: FamilyInviteBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, async ({ batch, now, membership }): Promise<MutationOutcome<{ code: string; inviteId: string }>> => {
    const me = requireEarner(membership)
    const contact = body.contact.trim()
    const kind = contact.includes('@') ? 'email' : 'phone'
    const dup = await deps.db
      .prepare("SELECT id FROM family_invites WHERE pot_id = ? AND lower(contact) = lower(?) AND status = 'pending'")
      .bind(me.pot_id, contact)
      .first<{ id: string }>()
    if (dup) throw invalidState('You already invited them. Share the same code again.')
    const code = newInviteCode()
    const inviteId = newId('fin')
    batch.add(
      "INSERT INTO family_invites (id, pot_id, contact, contact_kind, role, code, status, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
      inviteId,
      me.pot_id,
      contact,
      kind,
      body.role,
      code,
      userId,
      now,
    )
    addEvent(batch, {
      potId: me.pot_id,
      kind: 'invited',
      actorUserId: userId,
      detail: 'Invited ' + contact + ' as ' + (body.role === 'earner' ? 'an earner' : 'a family member') + '.',
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'family.invite',
      target: inviteId,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { role: body.role },
      now,
    })
    return { result: { code, inviteId }, message: 'Invite ready. Share code ' + code + '.', status: 201 }
  })
}

export async function cancelFamilyInvite(deps: Deps, userId: string, inviteId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, async ({ batch, now, membership }): Promise<MutationOutcome<{ cancelled: true }>> => {
    const me = requireEarner(membership)
    const inv = await deps.db.prepare('SELECT * FROM family_invites WHERE id = ? AND pot_id = ?').bind(inviteId, me.pot_id).first<InviteRow>()
    if (!inv) throw notFound('Invite')
    if (inv.status !== 'pending') throw invalidState('That invite is no longer open.')
    batch.add("UPDATE family_invites SET status = 'cancelled' WHERE id = ?", inviteId)
    audit(batch, { actorType: 'user', actorId: userId, action: 'family.invite_cancel', target: inviteId, requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { cancelled: true }, message: 'Invite cancelled.' }
  })
}

export async function acceptFamilyInvite(deps: Deps, userId: string, body: FamilyAcceptBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, async ({ snap, batch, now, membership }): Promise<MutationOutcome<{ potId: string; role: FamilyRole }>> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish setup before joining a Family Pot.')
    if (membership) throw invalidState('You are already in a Family Pot. Leave it before joining another.')
    const code = normaliseCode(body.code)
    const inv = await deps.db.prepare('SELECT * FROM family_invites WHERE code = ?').bind(code).first<InviteRow>()
    if (!inv || inv.status !== 'pending') throw notFound('Invite')
    const pot = await potById(deps.db, inv.pot_id)
    if (!pot || pot.status !== 'active') throw notFound('Family Pot')
    if (pot.currency !== snap.user.currency) throw invalidState('This Family Pot uses a different currency.')
    if (inv.invited_by === userId) throw invalidState('You sent this invite. Share it with your family member.')
    guardPot(batch, pot.id, pot.version)
    const memberId = newId('fmb')
    const name = snap.user.name || 'Family member'
    batch.add(
      "INSERT INTO family_members (id, pot_id, user_id, role, display_name, status, share_percent, share_paused, weekly_limit, joined_at) VALUES (?, ?, ?, ?, ?, 'active', 1, ?, 0, ?)",
      memberId,
      pot.id,
      userId,
      inv.role,
      name,
      inv.role === 'earner' ? 1 : 0,
      now,
    )
    batch.add("UPDATE family_invites SET status = 'accepted', accepted_by = ? WHERE id = ? AND status = 'pending'", userId, inv.id)
    addEvent(batch, { potId: pot.id, kind: 'joined', actorUserId: userId, memberId, detail: name + ' joined ' + pot.name + '.', now })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'family.join',
      target: pot.id,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { role: inv.role },
      now,
    })
    return {
      result: { potId: pot.id, role: inv.role },
      message: inv.role === 'earner' ? 'You joined ' + pot.name + ' as an earner. Pick your share.' : 'You joined ' + pot.name + '.',
    }
  })
}

export async function setFamilyShare(deps: Deps, userId: string, body: FamilyShareBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, ({ batch, now, membership }): MutationOutcome<{ sharePercent: number; paused: boolean }> => {
    const me = requireEarner(membership)
    batch.add('UPDATE family_members SET share_percent = ?, share_paused = ? WHERE id = ?', body.sharePercent, body.paused ? 1 : 0, me.id)
    addEvent(batch, {
      potId: me.pot_id,
      kind: 'share',
      actorUserId: userId,
      memberId: me.id,
      sharePercent: body.sharePercent,
      detail: body.paused ? me.display_name + ' paused their family share.' : me.display_name + ' shares ' + body.sharePercent + '% of each shift.',
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'family.share',
      target: me.pot_id,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { sharePercent: body.sharePercent, paused: body.paused },
      now,
    })
    return {
      result: { sharePercent: body.sharePercent, paused: body.paused },
      message: body.paused
        ? 'Family share paused. Nothing goes to the pot until you turn it back on.'
        : body.sharePercent + '% of each finished shift now goes to your Family Pot.',
    }
  })
}

export async function setFamilyLimit(deps: Deps, userId: string, memberId: string, body: FamilyLimitBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, async ({ snap, batch, now, membership }): Promise<MutationOutcome<{ weeklyLimit: number }>> => {
    const me = requireEarner(membership)
    const target = await targetMember(deps.db, me.pot_id, memberId)
    batch.add('UPDATE family_members SET weekly_limit = ? WHERE id = ?', body.weeklyLimit, target.id)
    const text = target.display_name + ' can spend up to ' + formatMoney(body.weeklyLimit, snap.user.currency) + ' a week.'
    addEvent(batch, { potId: me.pot_id, kind: 'limit', actorUserId: userId, memberId: target.id, amount: body.weeklyLimit, detail: text, now })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'family.limit',
      target: target.id,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { weeklyLimit: body.weeklyLimit },
      now,
    })
    return { result: { weeklyLimit: body.weeklyLimit }, message: text }
  })
}

export async function setFamilyFreeze(
  deps: Deps,
  userId: string,
  memberId: string,
  body: FamilyFreezeBody,
  meta: RequestMeta,
  idem: IdempotencyContext | null,
) {
  return runFamilyMutation(deps, userId, idem, async ({ batch, now, membership }): Promise<MutationOutcome<{ frozen: boolean }>> => {
    const me = requireEarner(membership)
    const target = await targetMember(deps.db, me.pot_id, memberId)
    if (target.id === me.id) throw invalidState('You cannot freeze yourself.')
    batch.add('UPDATE family_members SET status = ? WHERE id = ?', body.frozen ? 'frozen' : 'active', target.id)
    addEvent(batch, {
      potId: me.pot_id,
      kind: body.frozen ? 'freeze' : 'unfreeze',
      actorUserId: userId,
      memberId: target.id,
      detail: target.display_name + (body.frozen ? "'s card is frozen." : "'s card is unfrozen."),
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: body.frozen ? 'family.freeze' : 'family.unfreeze',
      target: target.id,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      now,
    })
    return {
      result: { frozen: body.frozen },
      message: body.frozen ? target.display_name + " is frozen. Their card can't spend for now." : target.display_name + ' can use their card again.',
    }
  })
}

export async function removeFamilyMember(deps: Deps, userId: string, memberId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, async ({ batch, now, membership }): Promise<MutationOutcome<{ removed: true }>> => {
    const me = requireEarner(membership)
    const target = await targetMember(deps.db, me.pot_id, memberId)
    if (target.id === me.id) throw invalidState('You cannot remove yourself.')
    batch.add("UPDATE family_members SET status = 'removed' WHERE id = ?", target.id)
    addEvent(batch, {
      potId: me.pot_id,
      kind: 'removed',
      actorUserId: userId,
      memberId: target.id,
      detail: target.display_name + ' was removed from the Family Pot.',
      now,
    })
    audit(batch, { actorType: 'user', actorId: userId, action: 'family.remove', target: target.id, requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { removed: true }, message: target.display_name + ' was removed from the Family Pot.' }
  })
}

export async function leaveFamily(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(deps, userId, idem, async ({ batch, now, membership }): Promise<MutationOutcome<{ left: true }>> => {
    if (!membership) throw invalidState('You are not in a Family Pot.')
    if (membership.role === 'earner') {
      const others = await deps.db
        .prepare("SELECT COUNT(*) AS n FROM family_members WHERE pot_id = ? AND role = 'earner' AND status <> 'removed' AND id <> ?")
        .bind(membership.pot_id, membership.id)
        .first<{ n: number }>()
      if ((others?.n ?? 0) === 0) {
        const rest = await deps.db
          .prepare("SELECT COUNT(*) AS n FROM family_members WHERE pot_id = ? AND status <> 'removed' AND id <> ?")
          .bind(membership.pot_id, membership.id)
          .first<{ n: number }>()
        if ((rest?.n ?? 0) > 0) throw invalidState('You are the only earner. Remove the other members first.')
        batch.add("UPDATE family_pots SET status = 'closed' WHERE id = ?", membership.pot_id)
      }
    }
    batch.add("UPDATE family_members SET status = 'removed' WHERE id = ?", membership.id)
    addEvent(batch, {
      potId: membership.pot_id,
      kind: 'left',
      actorUserId: userId,
      memberId: membership.id,
      detail: membership.display_name + ' left the Family Pot.',
      now,
    })
    audit(batch, { actorType: 'user', actorId: userId, action: 'family.leave', target: membership.pot_id, requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { left: true }, message: 'You left the Family Pot.' }
  })
}

/** Simulated card spend from the family pot, within the member's weekly limit. */
export async function spendFromFamily(deps: Deps, userId: string, body: FamilySpendBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(
    deps,
    userId,
    idem,
    async ({ snap, batch, now, membership }): Promise<MutationOutcome<{ amount: number; availableAfter: number }>> => {
      if (!membership) throw invalidState('You are not in a Family Pot.')
      const pot = await potById(deps.db, membership.pot_id)
      if (!pot) throw notFound('Family Pot')
      const cur = pot.currency
      if (membership.status === 'frozen') throw new AppError('forbidden', 'Your family card is frozen. Ask the earner to unfreeze it.')
      const balance = await accountBalance(deps.db, familyAccount(pot.id, cur))
      const spent = await spentSince(deps.db, membership.id, now - FAMILY_WEEK_MS)
      const available = familyAvailableToMember({ potBalance: balance, weeklyLimit: membership.weekly_limit, spentThisWeek: spent, frozen: false })
      if (body.amount > available) {
        const limitLeft = Math.max(0, membership.weekly_limit - spent)
        const reason =
          membership.weekly_limit === 0
            ? 'No weekly limit is set for you yet. Ask the earner to set one.'
            : body.amount > limitLeft
              ? 'That is over your weekly limit. You can spend up to ' + formatMoney(available, cur) + ' right now.'
              : 'The Family Pot only has ' + formatMoney(available, cur) + ' for you right now.'
        throw new AppError('limit_exceeded', reason)
      }
      const entry = postEntry(batch, {
        kind: 'family_spend',
        description: 'Family card spend ' + formatMoney(body.amount, cur),
        currency: cur,
        userId,
        simMonth: snap.user.sim_month,
        idempotencyKey: idem?.key ?? null,
        now,
        postings: [
          { account: familyAccount(pot.id, cur), amount: -body.amount },
          { account: systemAccount('family_spend', cur), amount: body.amount },
        ],
      })
      batch.add(
        'INSERT INTO family_spends (id, pot_id, member_id, user_id, amount, merchant, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        newId('fsp'),
        pot.id,
        membership.id,
        userId,
        body.amount,
        body.merchant,
        now,
      )
      addEvent(batch, {
        potId: pot.id,
        kind: 'spend',
        actorUserId: userId,
        memberId: membership.id,
        amount: body.amount,
        detail: membership.display_name + ' spent ' + formatMoney(body.amount, cur) + ' at ' + body.merchant + '.',
        entryId: entry,
        now,
      })
      new ActivityWriter(batch, userId, now, cur).add(
        snap.user.sim_month,
        'family',
        'Family card spend',
        formatMoney(body.amount, cur) + ' at ' + body.merchant + ' from ' + pot.name + '.',
        -body.amount,
        entry,
      )
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'family.spend',
        target: pot.id,
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { amount: body.amount },
        now,
      })
      return {
        result: { amount: body.amount, availableAfter: available - body.amount },
        message: formatMoney(body.amount, cur) + ' spent on your family card (test money).',
        status: 201,
      }
    },
  )
}

export async function markFamilyNoticesSeen(deps: Deps, userId: string) {
  await deps.db.prepare('UPDATE family_notices SET seen = 1 WHERE user_id = ? AND seen = 0').bind(userId).run()
}

// ------------------------------------------------------ shift pay hook ---

/**
 * Called inside the earner's shift-completion batch. If the earner has an active,
 * unpaused family share, moves that % of the shift's base pay into the family pot
 * and tells each member what they can use.
 * Returns the amount shared (0 if nothing).
 */
export async function contributeFamilyShare(
  deps: Deps,
  batch: Batch,
  snap: UserSnapshot,
  shift: { id: string; dayIndex: number; earned: number; label: string },
  now: number,
): Promise<number> {
  const me = await membershipOf(deps.db, snap.user.id)
  if (!me || me.role !== 'earner' || me.share_paused === 1) return 0
  const pot = await potById(deps.db, me.pot_id)
  if (!pot || pot.status !== 'active' || pot.currency !== snap.user.currency) return 0
  const cur = pot.currency
  let amount = familyShareAmount(shift.earned, me.share_percent)
  if (amount <= 0) return 0
  const potStats = await loadPotStats(deps.db, cur)
  if (amount > potStats.availableCash) amount = Math.max(0, potStats.availableCash)
  if (amount <= 0) return 0

  // Serialise with spends and other family changes.
  guardPot(batch, pot.id, pot.version)
  const entry = postEntry(batch, {
    kind: 'family_contribution',
    description: 'Family share ' + me.share_percent + '% of ' + shift.label,
    currency: cur,
    userId: snap.user.id,
    simMonth: snap.user.sim_month,
    now,
    postings: [
      { account: systemAccount('kalo_pot', cur), amount: -amount },
      { account: familyAccount(pot.id, cur), amount },
      { account: systemAccount('loan_book', cur), amount },
      { account: userAccount(snap.user.id, 'credit', cur), amount: -amount },
    ],
  })
  batch.add('UPDATE work_links SET family_shared = family_shared + ? WHERE user_id = ?', amount, snap.user.id)
  addEvent(batch, {
    potId: pot.id,
    kind: 'contribution',
    actorUserId: snap.user.id,
    memberId: me.id,
    amount,
    sharePercent: me.share_percent,
    shiftPay: shift.earned,
    simMonth: snap.user.sim_month,
    dayIndex: shift.dayIndex,
    detail: me.display_name + ' shared ' + me.share_percent + '% of ' + shift.label + ': ' + formatMoney(amount, cur) + '.',
    entryId: entry,
    now,
  })
  new ActivityWriter(batch, snap.user.id, now, cur).add(
    snap.user.sim_month,
    'family',
    'Shared with your Family Pot',
    formatMoney(amount, cur) + ' (' + me.share_percent + '% of ' + shift.label + ') went to ' + pot.name + '. It comes off payday.',
    -amount,
    entry,
  )

  const balanceAfter = (await accountBalance(deps.db, familyAccount(pot.id, cur))) + amount
  const members = await deps.db
    .prepare("SELECT * FROM family_members WHERE pot_id = ? AND status <> 'removed' AND user_id <> ?")
    .bind(pot.id, snap.user.id)
    .all<MemberRow>()
  for (const m of members.results ?? []) {
    // Other earners also hear about it; members only ever see what they can use.
    const spent = await spentSince(deps.db, m.id, now - FAMILY_WEEK_MS)
    const available =
      m.role === 'earner'
        ? balanceAfter
        : familyAvailableToMember({ potBalance: balanceAfter, weeklyLimit: m.weekly_limit, spentThisWeek: spent, frozen: m.status === 'frozen' })
    if (available <= 0) continue
    batch.add(
      'INSERT INTO family_notices (id, pot_id, user_id, amount, message, seen, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      newId('fnt'),
      pot.id,
      m.user_id,
      available,
      formatMoney(available, cur) + ' is ready to use on your Kalo card',
      now,
    )
  }
  return amount
}

/**
 * Demo helper: finish the next shift that can be finished (linking demo work first if
 * needed). Goes through the same family-share hook as "Finish shift".
 */
export async function simulateFamilyShift(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runFamilyMutation(
    deps,
    userId,
    idem,
    async ({ snap, batch, now, membership }): Promise<MutationOutcome<{ shiftId: string; earnedAmount: number; familyShare: number }>> => {
      requireEarner(membership)
      if (snap.user.identity_status !== 'passed') throw invalidState('Finish the ID check before linking work.')
      const cur = snap.user.currency
      let shiftId: string
      let earned: number
      let dayIndex: number
      let label: string
      const insertShift = (day: number, name: string, rate: number) => {
        const id = newId('shf')
        batch.add(
          "INSERT INTO work_shifts (id, user_id, sim_month, day_index, label, start_time, end_time, hours_hundredths, hourly_rate, earned_amount, status, completed_at, punched_in, punched_out, tips_amount, bonus_amount) VALUES (?, ?, ?, ?, ?, '09:00', '17:00', 800, ?, ?, 'completed', ?, 1, 1, 0, 0)",
          id,
          userId,
          snap.user.sim_month,
          day,
          name,
          rate,
          earnedWages(800, rate),
          now,
        )
        return id
      }
      if (!snap.workLink) {
        batch.add(
          "INSERT INTO work_links (user_id, connector, hours_hundredths, hourly_rate, earned, drawn, expected_pay, linked_at, cap_bps, earnings_window, sim_day, preview_empty, shift_sync_method) VALUES (?, 'open_banking', 0, ?, 0, 0, 0, ?, 5000, 'day', ?, 0, 'demo_connector')",
          userId,
          DEMO_HOURLY_RATE,
          now,
          DEMO_SIM_DAY,
        )
        dayIndex = DEMO_SIM_DAY
        label = 'Shift · today'
        earned = earnedWages(800, DEMO_HOURLY_RATE)
        shiftId = insertShift(dayIndex, label, DEMO_HOURLY_RATE)
      } else {
        const open = snap.shifts
          .filter((s) => s.sim_month === snap.user.sim_month && !(s.status === 'completed' && s.punched_out === 1) && s.day_index <= snap.workLink!.sim_day)
          .sort((a, b) => a.day_index - b.day_index)[0]
        if (open) {
          shiftId = open.id
          dayIndex = open.day_index
          label = open.label
          earned = earnedWages(open.hours_hundredths, open.hourly_rate)
          batch.add(
            "UPDATE work_shifts SET status = 'completed', earned_amount = ?, completed_at = ?, punched_in = 1, punched_out = 1 WHERE id = ? AND user_id = ?",
            earned,
            now,
            shiftId,
            userId,
          )
        } else {
          dayIndex = snap.workLink.sim_day
          label = 'Extra demo shift'
          earned = earnedWages(800, snap.workLink.hourly_rate)
          shiftId = insertShift(dayIndex, label, snap.workLink!.hourly_rate)
        }
      }
      batch.add('UPDATE work_links SET preview_empty = 0 WHERE user_id = ?', userId)
      const familyShare = await contributeFamilyShare(deps, batch, snap, { id: shiftId, dayIndex, earned, label }, now)
      // Recompute the link totals from finished shifts (the rows above are in this batch, so add this shift by hand).
      const done = snap.shifts.filter((s) => s.sim_month === snap.user.sim_month && s.status === 'completed' && s.punched_out === 1 && s.id !== shiftId)
      const total = done.reduce((a, s) => a + s.earned_amount, 0) + earned
      const hours = done.reduce((a, s) => a + s.hours_hundredths, 0) + (snap.shifts.find((s) => s.id === shiftId)?.hours_hundredths ?? 800)
      batch.add('UPDATE work_links SET earned = ?, expected_pay = ?, hours_hundredths = ? WHERE user_id = ?', total, total, hours, userId)
      new ActivityWriter(batch, userId, now, cur).add(
        snap.user.sim_month,
        'work_linked',
        'Shift finished',
        label + ' is finished. ' + formatMoney(earned, cur) + ' of base pay is now ready.',
      )
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'family.simulate_shift',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { shiftId, familyShare },
        now,
      })
      return {
        result: { shiftId, earnedAmount: earned, familyShare },
        message:
          familyShare > 0
            ? label + ' finished: ' + formatMoney(earned, cur) + ' earned, ' + formatMoney(familyShare, cur) + ' shared with your Family Pot.'
            : label + ' finished: ' + formatMoney(earned, cur) + ' earned. Nothing was shared with your Family Pot.',
      }
    },
    { guardPot: false },
  )
}

// ------------------------------------------------------------- payday ---

/** Adds the earner's family share to the payday settlement. Called from settleEarnedPayday. */
export function settleFamilySharePayday(batch: Batch, link: { family_shared?: number }, userId: string, currency: Currency, month: number, now: number) {
  const shared = link.family_shared ?? 0
  if (shared <= 0) return
  batch.add('UPDATE work_links SET family_shared = 0 WHERE user_id = ?', userId)
  postEntry(batch, {
    kind: 'family_payday',
    description: 'Payday deduction for Family Pot ' + formatMoney(shared, currency),
    currency,
    userId,
    simMonth: month,
    now,
    postings: [
      { account: userAccount(userId, 'credit', currency), amount: shared },
      { account: systemAccount('loan_book', currency), amount: -shared },
      { account: systemAccount('kalo_pot', currency), amount: shared },
      { account: systemAccount('pot_reserve', currency), amount: -shared },
    ],
  })
  batch.add("UPDATE family_events SET settled = 1 WHERE actor_user_id = ? AND kind = 'contribution' AND settled = 0", userId)
}

/** Family shares this earner made in the current pay month, for reducing what they can draw. */
export async function familySharesThisMonth(
  db: D1Database,
  userId: string,
  simMonth: number,
): Promise<{ amount: number; dayIndex: number; settled: boolean }[]> {
  const r = await db
    .prepare("SELECT amount, day_index, settled FROM family_events WHERE actor_user_id = ? AND kind = 'contribution' AND sim_month = ?")
    .bind(userId, simMonth)
    .all<{ amount: number | null; day_index: number | null; settled: number }>()
  return (r.results ?? []).map((x) => ({ amount: x.amount ?? 0, dayIndex: x.day_index ?? 0, settled: x.settled === 1 }))
}

// --------------------------------------------------------------- view ---

async function noticesFor(db: D1Database, userId: string): Promise<FamilyNoticeDTO[]> {
  const r = await db
    .prepare('SELECT id, message, amount, created_at FROM family_notices WHERE user_id = ? AND seen = 0 ORDER BY created_at DESC LIMIT 5')
    .bind(userId)
    .all<{ id: string; message: string; amount: number; created_at: number }>()
  return (r.results ?? []).map((n) => ({ id: n.id, message: n.message, amount: n.amount, createdAt: n.created_at }))
}

async function pendingInvitesFor(db: D1Database, email: string): Promise<FamilyPendingInviteDTO[]> {
  const r = await db
    .prepare(
      "SELECT i.code, i.role, p.name AS pot_name, u.name AS inviter FROM family_invites i JOIN family_pots p ON p.id = i.pot_id AND p.status = 'active' JOIN users u ON u.id = i.invited_by WHERE i.status = 'pending' AND i.contact_kind = 'email' AND lower(i.contact) = lower(?) ORDER BY i.created_at DESC LIMIT 5",
    )
    .bind(email)
    .all<{ code: string; role: FamilyRole; pot_name: string; inviter: string }>()
  return (r.results ?? []).map((i) => ({ code: i.code, potName: i.pot_name, invitedBy: i.inviter || 'A family member', role: i.role }))
}

const EVENT_TITLES: Record<string, string> = {
  created: 'Family Pot started',
  invited: 'Invite sent',
  joined: 'Joined',
  share: 'Share changed',
  contribution: 'Shift share paid in',
  limit: 'Weekly limit set',
  spend: 'Card spend',
  freeze: 'Card frozen',
  unfreeze: 'Card unfrozen',
  removed: 'Member removed',
  left: 'Left the pot',
  payday: 'Payday',
}

export async function getFamily(deps: Deps, userId: string): Promise<FamilyDTO> {
  const user = await deps.db
    .prepare("SELECT id, email, name, currency FROM users WHERE id = ? AND status = 'active'")
    .bind(userId)
    .first<{ id: string; email: string; name: string; currency: Currency }>()
  if (!user) throw new AppError('session_expired', 'Your account is no longer active. Please log in again.')
  const [notices, pendingInvites] = await Promise.all([noticesFor(deps.db, userId), pendingInvitesFor(deps.db, user.email)])
  const me = await membershipOf(deps.db, userId)
  const pot = me ? await potById(deps.db, me.pot_id) : null
  if (!me || !pot) return { status: 'none', currency: user.currency, notices: [], pendingInvites }
  const now = deps.now()
  const balance = await accountBalance(deps.db, familyAccount(pot.id, pot.currency))

  if (me.role === 'member') {
    // A frozen card cannot use anything, so don't show a stale "ready to use" notice.
    const memberNotices = me.status === 'frozen' ? [] : notices
    const spent = await spentSince(deps.db, me.id, now - FAMILY_WEEK_MS)
    const spends = await deps.db
      .prepare('SELECT id, merchant, amount, created_at FROM family_spends WHERE member_id = ? ORDER BY created_at DESC LIMIT 20')
      .bind(me.id)
      .all<{ id: string; merchant: string; amount: number; created_at: number }>()
    return {
      status: 'member',
      currency: pot.currency,
      notices: memberNotices,
      pendingInvites,
      potName: pot.name,
      memberName: me.display_name,
      frozen: me.status === 'frozen',
      availableToYou: familyAvailableToMember({ potBalance: balance, weeklyLimit: me.weekly_limit, spentThisWeek: spent, frozen: me.status === 'frozen' }),
      yourWeeklyLimit: me.weekly_limit,
      spentThisWeek: spent,
      cardSpends: (spends.results ?? []).map((s) => ({ id: s.id, merchant: s.merchant, amount: s.amount, createdAt: s.created_at })),
    }
  }

  const members = await deps.db
    .prepare("SELECT * FROM family_members WHERE pot_id = ? AND status <> 'removed' ORDER BY joined_at")
    .bind(pot.id)
    .all<MemberRow>()
  const memberDTOs: FamilyMemberDTO[] = []
  for (const m of members.results ?? []) {
    const spent = await spentSince(deps.db, m.id, now - FAMILY_WEEK_MS)
    memberDTOs.push({
      id: m.id,
      name: m.display_name,
      role: m.role,
      status: m.status,
      isYou: m.user_id === userId,
      weeklyLimit: m.weekly_limit,
      spentThisWeek: spent,
      available: familyAvailableToMember({ potBalance: balance, weeklyLimit: m.weekly_limit, spentThisWeek: spent, frozen: m.status === 'frozen' }),
      sharePercent: m.role === 'earner' ? m.share_percent : null,
      sharePaused: m.role === 'earner' ? m.share_paused === 1 : null,
    })
  }
  const invites = await deps.db
    .prepare("SELECT * FROM family_invites WHERE pot_id = ? AND status = 'pending' ORDER BY created_at DESC")
    .bind(pot.id)
    .all<InviteRow>()
  const events = await deps.db
    .prepare(
      'SELECT e.*, m.display_name AS member_name FROM family_events e LEFT JOIN family_members m ON m.id = e.member_id WHERE e.pot_id = ? ORDER BY e.created_at DESC, e.seq DESC LIMIT 40',
    )
    .bind(pot.id)
    .all<{ id: string; kind: string; detail: string | null; amount: number | null; member_name: string | null; created_at: number }>()
  const contributed = await deps.db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM family_events WHERE pot_id = ? AND kind = 'contribution' AND actor_user_id = ?")
    .bind(pot.id, userId)
    .first<{ n: number }>()
  const link = await deps.db
    .prepare('SELECT hourly_rate, sim_day FROM work_links WHERE user_id = ?')
    .bind(userId)
    .first<{ hourly_rate: number; sim_day: number }>()
  const next = link
    ? await deps.db
        .prepare(
          "SELECT s.id, s.label, s.hours_hundredths, s.hourly_rate FROM work_shifts s JOIN work_links w ON w.user_id = s.user_id WHERE s.user_id = ? AND s.sim_month = (SELECT sim_month FROM users WHERE id = ?) AND NOT (s.status = 'completed' AND s.punched_out = 1) AND s.day_index <= w.sim_day ORDER BY s.day_index LIMIT 1",
        )
        .bind(userId, userId)
        .first<{ id: string; label: string; hours_hundredths: number; hourly_rate: number }>()
    : null
  return {
    status: 'earner',
    currency: pot.currency,
    notices,
    pendingInvites,
    pot: { id: pot.id, name: pot.name, balance, contributedByYou: contributed?.n ?? 0 },
    you: { memberId: me.id, sharePercent: me.share_percent, sharePaused: me.share_paused === 1, workLinked: !!link },
    members: memberDTOs,
    invites: (invites.results ?? []).map((i) => ({
      id: i.id,
      contact: i.contact,
      contactKind: i.contact_kind,
      role: i.role,
      code: i.code,
      status: i.status,
      createdAt: i.created_at,
    })),
    activity: (events.results ?? []).map((e) => ({
      id: e.id,
      kind: e.kind,
      title: EVENT_TITLES[e.kind] ?? e.kind,
      detail: e.detail,
      amount: e.amount,
      memberName: e.member_name,
      createdAt: e.created_at,
    })),
    nextShift: !link
      ? { id: 'today', label: 'Shift · today', estimatedPay: earnedWages(800, DEMO_HOURLY_RATE) }
      : next
        ? { id: next.id, label: next.label, estimatedPay: earnedWages(next.hours_hundredths, next.hourly_rate) }
        : { id: 'extra', label: 'Extra demo shift', estimatedPay: earnedWages(800, link.hourly_rate) },
  }
}

/**
 * Family shares count like draws against the earner's Anytime Pay: they reduce what
 * can be taken now and add to the payday deduction. Applied to the earned-pay view.
 */
export function applyFamilySharesToEarnedPay<
  T extends { linked: boolean; availableNow: number; paydayDeduction: number; paydayRemaining: number; windows: { available: number; drawn: number }[] },
>(view: T, shares: { amount: number; settled: boolean }[]): T {
  if (!view.linked) return view
  const open = shares.filter((x) => !x.settled).reduce((a, x) => a + x.amount, 0)
  if (open <= 0) return view
  return {
    ...view,
    availableNow: Math.max(0, view.availableNow - open),
    paydayDeduction: view.paydayDeduction + open,
    paydayRemaining: Math.max(0, view.paydayRemaining - open),
    windows: view.windows.map((w) => ({ ...w, available: Math.max(0, w.available - open), drawn: w.drawn + open })),
  }
}
