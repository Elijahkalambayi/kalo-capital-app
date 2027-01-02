import type {
  ConnectJobBody,
  EmployerIdBody,
  EmployerPilotOverviewDTO,
  EmployerStaffDTO,
  EmployerSummaryDTO,
  EmployerUpsertBody,
  PayCycle,
  PaydayDeductionDTO,
  ShiftCsvBody,
  ShiftSyncMethod,
} from '@kalo/shared'
import {
  DEMO_SIM_DAY,
  PAY_CYCLE_LABEL,
  PILOT_STATUS_BADGE,
  PROTOTYPE_EMPLOYER_NOTICE,
  SAMPLE_SYNC_HOURS_HUNDREDTHS,
  emailDomain,
  earnedWages,
  normalizeInviteCode,
  parseShiftCsv,
  paydayDeductionCsv,
  paydayDeductionRow,
  simulatedMonthLabel,
} from '@kalo/shared'
import { AppError, invalidState, notFound } from '../../http/errors'
import { Batch, ConcurrencyConflict, jitter } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { seedShifts } from './earned'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { recordIdempotency, runUserMutation } from './mutation'
import { loadSnapshot, type EmployerRow, type UserRow, type WorkLinkRow, type WorkShiftRow } from './snapshot'

const MAX_ATTEMPTS = 4

function toEmployerSummary(row: EmployerRow): EmployerSummaryDTO {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    workEmailDomain: row.work_email_domain,
    payCycle: row.pay_cycle,
    payCycleLabel: PAY_CYCLE_LABEL[row.pay_cycle],
    hourlyRate: row.hourly_rate,
    status: 'pilot',
    statusBadge: PILOT_STATUS_BADGE,
  }
}

function payDateLabel(epoch: number, month: number, cycle: PayCycle): string {
  const label = simulatedMonthLabel(epoch, month, false)
  if (cycle === 'weekly') return `This week's payday · ${label}`
  if (cycle === 'fortnightly') return `This fortnight's payday · ${label}`
  return `Month-end payday · ${label}`
}

function sampleCsvDate(epoch: number, month: number, simDay: number): string {
  const start = new Date(epoch)
  const total = start.getUTCFullYear() * 12 + start.getUTCMonth() + month
  const year = Math.floor(total / 12)
  const monthIndex = total % 12
  const day = String(Math.min(28, simDay + 1)).padStart(2, '0')
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${day}`
}

async function employerById(db: D1Database, id: string): Promise<EmployerRow> {
  const row = await db.prepare('SELECT * FROM employers WHERE id = ?').bind(id).first<EmployerRow>()
  if (!row) throw notFound('Employer')
  return row
}

async function employerByInvite(db: D1Database, code: string): Promise<EmployerRow | null> {
  return db.prepare('SELECT * FROM employers WHERE invite_code = ?').bind(normalizeInviteCode(code)).first<EmployerRow>()
}

async function employerByDomain(db: D1Database, domain: string): Promise<EmployerRow | null> {
  return db.prepare('SELECT * FROM employers WHERE work_email_domain = ?').bind(domain.toLowerCase()).first<EmployerRow>()
}

export async function listEmployers(deps: Deps): Promise<{ employers: EmployerSummaryDTO[] }> {
  const { results } = await deps.db.prepare('SELECT * FROM employers ORDER BY name').all<EmployerRow>()
  return { employers: (results ?? []).map(toEmployerSummary) }
}

function hoursThisPeriod(shifts: WorkShiftRow[], simMonth: number): number {
  return shifts.filter((s) => s.sim_month === simMonth && s.status === 'completed' && s.punched_out === 1).reduce((a, s) => a + s.hours_hundredths, 0)
}

export async function loadPilotOverview(deps: Deps, actorId: string, employerId?: string | null): Promise<EmployerPilotOverviewDTO> {
  const actor = await loadSnapshot(deps.db, actorId, { full: false })
  if (!actor) throw new AppError('unauthorized', 'Your account was not found. Please log in again.')
  const fallbackId = actor.workLink?.employer_id ?? 'emp_northgate'
  const employer = await employerById(deps.db, employerId || fallbackId)
  const payDate = payDateLabel(actor.user.sim_epoch, actor.user.sim_month, employer.pay_cycle)

  const staffRows = await deps.db
    .prepare(
      `SELECT s.user_id, s.work_email, s.verified, s.hourly_rate, u.name, u.email, u.sim_month,
              COALESCE(w.drawn, 0) AS drawn, COALESCE(w.fees_owed, 0) AS fees_owed
       FROM employer_staff s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN work_links w ON w.user_id = s.user_id
       WHERE s.employer_id = ? AND u.status = 'active'
       ORDER BY u.name, u.email`,
    )
    .bind(employer.id)
    .all<{
      user_id: string
      work_email: string | null
      verified: number
      hourly_rate: number
      name: string
      email: string
      sim_month: number
      drawn: number
      fees_owed: number
    }>()

  const staff: EmployerStaffDTO[] = []
  const paydayRows: PaydayDeductionDTO[] = []
  for (const row of staffRows.results ?? []) {
    const snap = await loadSnapshot(deps.db, row.user_id, { full: false })
    const hours = snap ? hoursThisPeriod(snap.shifts, snap.user.sim_month) : 0
    staff.push({
      userId: row.user_id,
      name: row.name || 'Staff member',
      email: row.email,
      workEmail: row.work_email,
      verified: row.verified === 1,
      hourlyRate: row.hourly_rate,
      hoursHundredths: hours,
      drawn: row.drawn,
      feesOwed: row.fees_owed,
    })
    const deduction = paydayDeductionRow({
      employeeName: row.name || 'Staff member',
      email: row.email,
      payDate,
      draws: (snap?.earnedDraws ?? [])
        .filter((d) => d.sim_month === (snap?.user.sim_month ?? 0))
        .map((d) => ({ amount: d.amount, fee: d.fee, settled: d.settled === 1 })),
    })
    paydayRows.push({
      employeeName: deduction.employeeName,
      email: deduction.email,
      drawsCount: deduction.drawsCount,
      grossDrawn: deduction.grossDrawn,
      feeTotal: deduction.feeTotal,
      totalPayrollDeduction: deduction.totalPayrollDeduction,
      payDate: deduction.payDate,
    })
  }

  return {
    employer: toEmployerSummary(employer),
    staff,
    payday: {
      payDate,
      rows: paydayRows,
      csv: paydayDeductionCsv(
        paydayRows.map((r) => ({
          employeeName: r.employeeName,
          email: r.email,
          drawsCount: r.drawsCount,
          grossDrawn: r.grossDrawn,
          feeTotal: r.feeTotal,
          totalPayrollDeduction: r.totalPayrollDeduction,
          payDate: r.payDate,
        })),
      ),
      filename: `${employer.invite_code.toLowerCase()}-payday-deductions.csv`,
    },
    sampleCsvDate: sampleCsvDate(actor.user.sim_epoch, actor.user.sim_month, actor.workLink?.sim_day ?? DEMO_SIM_DAY),
    notice: PROTOTYPE_EMPLOYER_NOTICE,
  }
}

function applyHourlyRate(batch: Batch, userId: string, simMonth: number, rate: number, shifts: WorkShiftRow[]) {
  batch.add('UPDATE work_links SET hourly_rate = ? WHERE user_id = ?', rate, userId)
  for (const shift of shifts.filter((s) => s.sim_month === simMonth)) {
    const earned = shift.status === 'completed' ? earnedWages(shift.hours_hundredths, rate) : 0
    batch.add('UPDATE work_shifts SET hourly_rate = ?, earned_amount = ? WHERE id = ? AND user_id = ?', rate, earned, shift.id, userId)
  }
}

function refreshEarnedTotals(batch: Batch, userId: string, simMonth: number, shifts: WorkShiftRow[], extra?: { hours: number; earned: number }) {
  const completed = shifts.filter((s) => s.sim_month === simMonth && s.status === 'completed' && s.punched_in === 1 && s.punched_out === 1)
  const total = completed.reduce((a, s) => a + s.earned_amount, 0) + (extra?.earned ?? 0)
  const hours = completed.reduce((a, s) => a + s.hours_hundredths, 0) + (extra?.hours ?? 0)
  batch.add('UPDATE work_links SET earned = ?, expected_pay = ?, hours_hundredths = ?, preview_empty = 0 WHERE user_id = ?', total, total, hours, userId)
}

function ensureWorkLink(
  batch: Batch,
  snap: { user: UserRow; workLink: WorkLinkRow | null; shifts: WorkShiftRow[] },
  employer: EmployerRow,
  method: ShiftSyncMethod,
  workEmail: string | null,
  now: number,
) {
  const userId = snap.user.id
  if (!snap.workLink) {
    batch.add(
      `INSERT INTO work_links (user_id, connector, hours_hundredths, hourly_rate, earned, drawn, expected_pay, linked_at, cap_bps, earnings_window, sim_day, preview_empty, employer_id, pay_cycle, shift_sync_method, work_email)
       VALUES (?, 'sage', 0, ?, 0, 0, 0, ?, 5000, 'day', ?, 0, ?, ?, ?, ?)`,
      userId,
      employer.hourly_rate,
      now,
      DEMO_SIM_DAY,
      employer.id,
      employer.pay_cycle,
      method,
      workEmail,
    )
    seedShifts(batch, userId, snap.user.sim_month, false, now, employer.hourly_rate)
  } else {
    batch.add(
      `UPDATE work_links SET employer_id = ?, pay_cycle = ?, shift_sync_method = ?, work_email = ?, hourly_rate = ?, connector = COALESCE(connector, 'sage') WHERE user_id = ?`,
      employer.id,
      employer.pay_cycle,
      method,
      workEmail,
      employer.hourly_rate,
      userId,
    )
    applyHourlyRate(batch, userId, snap.user.sim_month, employer.hourly_rate, snap.shifts)
    const hasShifts = snap.shifts.some((s) => s.sim_month === snap.user.sim_month)
    if (!hasShifts) seedShifts(batch, userId, snap.user.sim_month, false, now, employer.hourly_rate)
    else {
      const rerated = snap.shifts.map((s) =>
        s.sim_month === snap.user.sim_month
          ? { ...s, hourly_rate: employer.hourly_rate, earned_amount: s.status === 'completed' ? earnedWages(s.hours_hundredths, employer.hourly_rate) : 0 }
          : s,
      )
      refreshEarnedTotals(batch, userId, snap.user.sim_month, rerated)
    }
  }
}

/** Link a signed-in worker to a pilot employer by invite code or work email. */
export async function connectJob(deps: Deps, userId: string, body: ConnectJobBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, async (snap, batch, now): Promise<MutationOutcome<{ employerId: string; employerName: string }>> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding before connecting your job.')
    if (snap.user.identity_status !== 'passed') throw invalidState('Complete identity verification before connecting your job.')
    if (snap.workLink?.drawn) throw invalidState('Wait for payday to clear your Anytime Pay draws before switching employer.')

    let employer: EmployerRow | null = null
    let method: ShiftSyncMethod = 'invite_code'
    let workEmail: string | null = null
    if (body.inviteCode) {
      employer = await employerByInvite(deps.db, body.inviteCode)
      if (!employer) throw new AppError('not_found', 'That invite code is not recognised. Try KALO-DEMO or APEX-LON.')
    } else if (body.workEmail) {
      workEmail = body.workEmail
      employer = await employerByDomain(deps.db, emailDomain(body.workEmail))
      method = 'work_email'
      if (!employer)
        throw new AppError('not_found', 'No pilot employer matches that work email yet. Ask for an invite code, or try a Northgate or Apex demo email.')
    }
    if (!employer) throw new AppError('validation_failed', 'Enter an invite code or a work email.')

    batch.add('DELETE FROM employer_staff WHERE user_id = ?', userId)
    batch.add(
      `INSERT INTO employer_staff (employer_id, user_id, work_email, verified, hourly_rate, linked_via, linked_at)
       VALUES (?, ?, ?, 1, ?, ?, ?)`,
      employer.id,
      userId,
      workEmail,
      employer.hourly_rate,
      method === 'work_email' ? 'work_email' : 'invite_code',
      now,
    )
    ensureWorkLink(batch, snap, employer, method, workEmail, now)
    new ActivityWriter(batch, userId, now, snap.user.currency).add(
      snap.user.sim_month,
      'work_linked',
      'Job connected (simulated)',
      `${employer.name} · ${PAY_CYCLE_LABEL[employer.pay_cycle]} pay. Settled automatically on payday through payroll.`,
    )
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'work.connect',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { employerId: employer.id, method },
      now,
    })
    return {
      result: { employerId: employer.id, employerName: employer.name },
      message: `${employer.name} is connected. Punch out of today's shift to unlock day pay.`,
    }
  })
}

export async function unlinkJob(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ unlinked: true }> => {
    if (!snap.workLink && !snap.employer) throw invalidState('No job is connected yet.')
    if (snap.workLink?.drawn) throw invalidState('Wait for payday to clear your Anytime Pay draws before unlinking.')
    batch.add('DELETE FROM employer_staff WHERE user_id = ?', userId)
    batch.add('DELETE FROM work_shifts WHERE user_id = ?', userId)
    batch.add('DELETE FROM earned_draws WHERE user_id = ? AND settled = 1', userId)
    batch.add('DELETE FROM work_links WHERE user_id = ?', userId)
    new ActivityWriter(batch, userId, now, snap.user.currency).add(
      snap.user.sim_month,
      'work_linked',
      'Job unlinked',
      'You can connect another employer whenever you like.',
    )
    audit(batch, { actorType: 'user', actorId: userId, action: 'work.unlink', requestId: meta.requestId, ipHash: meta.ipHash, now })
    return { result: { unlinked: true }, message: 'Job unlinked. Connect another employer whenever you are ready.' }
  })
}

async function casUser(batch: Batch, user: UserRow, now: number) {
  batch.add('UPDATE users SET version = CASE WHEN version = ? THEN version + 1 ELSE -1 END, updated_at = ? WHERE id = ?', user.version, now, user.id)
}

async function runPilotMutation<R>(
  deps: Deps,
  actorId: string,
  extraUserIds: string[],
  idem: IdempotencyContext | null,
  build: (batch: Batch, now: number, actor: NonNullable<Awaited<ReturnType<typeof loadSnapshot>>>) => Promise<MutationOutcome<R>> | MutationOutcome<R>,
): Promise<MutationOutcome<R>> {
  const uniqueIds = [...new Set([actorId, ...extraUserIds])]
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const actor = await loadSnapshot(deps.db, actorId, { full: false })
    if (!actor) throw new AppError('unauthorized', 'Your account was not found. Please log in again.')
    const now = deps.now()
    const batch = new Batch(deps.db)
    for (const id of uniqueIds) {
      const snap = id === actorId ? actor : await loadSnapshot(deps.db, id, { full: false })
      if (!snap) continue
      await casUser(batch, snap.user, now)
    }
    const outcome = await build(batch, now, actor)
    if (idem) recordIdempotency(batch, actorId, idem, outcome, now)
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
    return outcome
  }
  throw new AppError('conflict', 'Please try again.', { retryable: true })
}

function creditCompletedShift(
  batch: Batch,
  userId: string,
  simMonth: number,
  dayIndex: number,
  hoursHundredths: number,
  hourlyRate: number,
  label: string,
  now: number,
) {
  const earned = earnedWages(hoursHundredths, hourlyRate)
  const startHour = 9
  const endMinutes = startHour * 60 + Math.round((hoursHundredths / 100) * 60)
  const endHour = Math.floor(endMinutes / 60)
  const endMin = endMinutes % 60
  batch.add(
    `INSERT INTO work_shifts (id, user_id, sim_month, day_index, label, start_time, end_time, hours_hundredths, hourly_rate, earned_amount, status, completed_at, punched_in, punched_out, tips_amount, bonus_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, 1, 1, 0, 0)`,
    newId('shf'),
    userId,
    simMonth,
    dayIndex,
    label,
    '09:00',
    `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`,
    hoursHundredths,
    hourlyRate,
    earned,
    now,
  )
  return { hours: hoursHundredths, earned }
}

async function staffByEmail(db: D1Database, employerId: string, email: string) {
  return db
    .prepare(
      `SELECT s.user_id FROM employer_staff s
       JOIN users u ON u.id = s.user_id
       WHERE s.employer_id = ? AND u.status = 'active' AND (lower(u.email) = ? OR lower(COALESCE(s.work_email, '')) = ?)`,
    )
    .bind(employerId, email.toLowerCase(), email.toLowerCase())
    .first<{ user_id: string }>()
}

export async function upsertEmployer(deps: Deps, userId: string, body: EmployerUpsertBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, async (snap, batch, now): Promise<MutationOutcome<{ employerId: string }>> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding before opening the Employer Pilot Portal.')
    const invite = normalizeInviteCode(body.inviteCode)
    const existingInvite = await employerByInvite(deps.db, invite)
    if (body.id) {
      const current = await employerById(deps.db, body.id)
      if (existingInvite && existingInvite.id !== current.id) throw new AppError('conflict', 'That invite code is already used by another employer.')
      batch.add(
        `UPDATE employers SET name = ?, invite_code = ?, work_email_domain = ?, pay_cycle = ?, hourly_rate = ?, updated_at = ? WHERE id = ?`,
        body.name,
        invite,
        body.workEmailDomain,
        body.payCycle,
        body.hourlyRate,
        now,
        current.id,
      )
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'pilot.employer.update',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { employerId: current.id },
        now,
      })
      return { result: { employerId: current.id }, message: `${body.name} updated. Staff can link with ${invite}.` }
    }
    if (existingInvite) throw new AppError('conflict', 'That invite code is already used. Choose another code.')
    const id = newId('emp')
    batch.add(
      `INSERT INTO employers (id, name, invite_code, work_email_domain, pay_cycle, hourly_rate, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pilot', ?, ?)`,
      id,
      body.name,
      invite,
      body.workEmailDomain,
      body.payCycle,
      body.hourlyRate,
      now,
      now,
    )
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'pilot.employer.create',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { employerId: id },
      now,
    })
    return { result: { employerId: id }, message: `${body.name} is ready. Share invite code ${invite} with staff.`, status: 201 }
  })
}

export async function syncSampleShifts(deps: Deps, userId: string, body: EmployerIdBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  const employer = await employerById(deps.db, body.employerId)
  const staff = await deps.db.prepare('SELECT user_id FROM employer_staff WHERE employer_id = ?').bind(employer.id).all<{ user_id: string }>()
  const staffIds = (staff.results ?? []).map((s) => s.user_id)
  if (staffIds.length === 0) throw invalidState('No staff are linked yet. Share the invite code first.')
  return runPilotMutation(deps, userId, staffIds, idem, async (batch, now, actor) => {
    let credited = 0
    for (const staffId of staffIds) {
      const snap = await loadSnapshot(deps.db, staffId, { full: false })
      if (!snap?.workLink) continue
      const extra = creditCompletedShift(
        batch,
        staffId,
        snap.user.sim_month,
        snap.workLink.sim_day,
        SAMPLE_SYNC_HOURS_HUNDREDTHS,
        snap.workLink.hourly_rate,
        'Sample rota sync',
        now,
      )
      refreshEarnedTotals(batch, staffId, snap.user.sim_month, snap.shifts, extra)
      batch.add(`UPDATE work_links SET shift_sync_method = 'sample_sync' WHERE user_id = ?`, staffId)
      new ActivityWriter(batch, staffId, now, snap.user.currency).add(
        snap.user.sim_month,
        'work_linked',
        'Shift hours synced',
        `${employer.name} synced a verified sample shift. Base pay is ready for Anytime Pay.`,
      )
      credited++
    }
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'pilot.shifts.sync',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { employerId: employer.id, credited },
      now,
    })
    void actor
    return { result: { credited }, message: `Synced sample shifts for ${credited} staff ${credited === 1 ? 'member' : 'members'}.` }
  })
}

export async function uploadShiftCsv(deps: Deps, userId: string, body: ShiftCsvBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  const employer = await employerById(deps.db, body.employerId)
  const parsed = parseShiftCsv(body.csv)
  if (parsed.errors.length)
    throw new AppError('validation_failed', parsed.errors[0]!.message, { fields: { csv: parsed.errors.map((e) => `Line ${e.line}: ${e.message}`).join(' ') } })
  if (parsed.rows.length === 0) throw new AppError('validation_failed', 'No shift rows found in that CSV.', { fields: { csv: 'Add at least one shift row.' } })

  const matches: { userId: string; row: (typeof parsed.rows)[number] }[] = []
  const skipped: string[] = []
  for (const row of parsed.rows) {
    const staff = await staffByEmail(deps.db, employer.id, row.email)
    if (!staff) skipped.push(row.email)
    else matches.push({ userId: staff.user_id, row })
  }
  if (matches.length === 0) throw invalidState('None of those emails match staff linked to this employer.')

  return runPilotMutation(
    deps,
    userId,
    matches.map((m) => m.userId),
    idem,
    async (batch, now) => {
      const extras = new Map<string, { hours: number; earned: number; shifts: WorkShiftRow[]; simMonth: number }>()
      for (const match of matches) {
        const snap = await loadSnapshot(deps.db, match.userId, { full: false })
        if (!snap?.workLink) continue
        const extra = creditCompletedShift(
          batch,
          match.userId,
          snap.user.sim_month,
          match.row.dayIndex,
          match.row.hoursHundredths,
          match.row.hourlyRate,
          `CSV shift · ${match.row.date}`,
          now,
        )
        const current = extras.get(match.userId) ?? { hours: 0, earned: 0, shifts: snap.shifts, simMonth: snap.user.sim_month }
        current.hours += extra.hours
        current.earned += extra.earned
        extras.set(match.userId, current)
        batch.add(`UPDATE work_links SET shift_sync_method = 'csv_upload', hourly_rate = ? WHERE user_id = ?`, match.row.hourlyRate, match.userId)
        new ActivityWriter(batch, match.userId, now, snap.user.currency).add(
          snap.user.sim_month,
          'work_linked',
          'Shift hours uploaded',
          `${employer.name} uploaded verified hours. Base pay is ready for Anytime Pay.`,
        )
      }
      for (const [staffId, extra] of extras) refreshEarnedTotals(batch, staffId, extra.simMonth, extra.shifts, extra)
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'pilot.shifts.csv',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { employerId: employer.id, credited: extras.size, skipped: skipped.length },
        now,
      })
      const skipNote = skipped.length ? ` ${skipped.length} row${skipped.length === 1 ? '' : 's'} did not match linked staff.` : ''
      return {
        result: { credited: extras.size, skipped: skipped.length },
        message: `Credited verified shifts for ${extras.size} staff ${extras.size === 1 ? 'member' : 'members'}.${skipNote}`,
      }
    },
  )
}

export function sampleShiftDateFor(user: UserRow, simDay = DEMO_SIM_DAY): string {
  return sampleCsvDate(user.sim_epoch, user.sim_month, simDay)
}
