import type { Pence } from './money'
import { gbp } from './money'
import type { Activity, ActivityKind, Goal, Risk, UserData, Drawdown } from './types'
import { getOpp, BAND_INFO } from './opportunities'
import { trustScore } from './trust'
import { decide, buildSchedule, activeDrawdown, outstanding } from './credit'

/**
 * Pure state transitions. Each action takes the current UserData and returns
 * either a new UserData or an error message, never mutating the input.
 */
export type Result = { ok: true; data: UserData; message?: string } | { ok: false; error: string }

export const WELCOME_FUNDS: Pence = 10000 // £100 test money
export const MAX_DEPOSIT: Pence = 100000 // £1,000 per deposit
export const MAX_WALLET: Pence = 1000000 // £10,000 test wallet cap
export const MIN_INVEST: Pence = 100 // £1

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2))

export function freshData(): UserData {
  return {
    version: 1,
    profile: { name: '', goal: null, risk: null, idCheck: 'none', onboarded: false },
    createdAt: Date.now(),
    month: 0,
    wallet: 0,
    activity: [],
    investments: [],
    oppRaised: {},
    credit: { status: 'none', limit: 0, apr: 0, decidedMonth: 0, decidedScore: 0, drawdowns: [] },
    savingMonths: [],
    scoreHistory: [],
    settings: { autopay: false, hideBalances: false },
  }
}

function clone(d: UserData): UserData {
  return structuredClone(d)
}

function log(d: UserData, kind: ActivityKind, title: string, amount?: Pence, detail?: string) {
  const a: Activity = { id: uid(), month: d.month, at: Date.now(), kind, title, amount, detail }
  d.activity.unshift(a)
  if (d.activity.length > 300) d.activity.length = 300
}

/** Upsert the Trust Score history point for the current simulated month. */
function finalize(d: UserData): UserData {
  const score = trustScore(d)
  const last = d.scoreHistory[d.scoreHistory.length - 1]
  if (last && last.month === d.month) last.score = score
  else d.scoreHistory.push({ month: d.month, score })
  return d
}

function markSaving(d: UserData) {
  if (!d.savingMonths.includes(d.month)) d.savingMonths.push(d.month)
}

/* ------------------------------ Onboarding ------------------------------ */

export function completeOnboarding(prev: UserData, p: { name: string; goal: Goal; risk: Risk }): Result {
  const name = p.name.trim()
  if (name.length < 2) return { ok: false, error: 'Please enter your first name.' }
  if (prev.profile.idCheck !== 'passed') return { ok: false, error: 'Complete the simulated identity check first.' }
  const d = clone(prev)
  d.profile = { ...d.profile, name: name.slice(0, 40), goal: p.goal, risk: p.risk, onboarded: true }
  if (!d.activity.some((a) => a.kind === 'welcome')) {
    d.wallet += WELCOME_FUNDS
    log(d, 'welcome', 'Welcome test money', WELCOME_FUNDS, 'Seeded so you can try the prototype. Not real money.')
  }
  return { ok: true, data: finalize(d) }
}

export function passIdCheck(prev: UserData): Result {
  const d = clone(prev)
  if (d.profile.idCheck !== 'passed') {
    d.profile.idCheck = 'passed'
    log(d, 'id', 'Simulated identity check passed', undefined, 'No real documents were collected.')
  }
  return { ok: true, data: finalize(d) }
}

export function updateProfile(prev: UserData, p: { name: string; goal: Goal; risk: Risk }): Result {
  const name = p.name.trim()
  if (name.length < 2) return { ok: false, error: 'Name must be at least 2 characters.' }
  const d = clone(prev)
  d.profile = { ...d.profile, name: name.slice(0, 40), goal: p.goal, risk: p.risk }
  return { ok: true, data: d, message: 'Profile saved.' }
}

export function updateSettings(prev: UserData, s: Partial<UserData['settings']>): Result {
  const d = clone(prev)
  d.settings = { ...d.settings, ...s }
  return { ok: true, data: d }
}

/* -------------------------------- Wallet -------------------------------- */

export function deposit(prev: UserData, amount: Pence): Result {
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Enter an amount above £0.' }
  if (amount > MAX_DEPOSIT) return { ok: false, error: `The most you can add in one go is ${gbp(MAX_DEPOSIT)} of test money.` }
  if (prev.wallet + amount > MAX_WALLET) return { ok: false, error: `The test wallet is capped at ${gbp(MAX_WALLET)}.` }
  const d = clone(prev)
  d.wallet += amount
  markSaving(d)
  log(d, 'deposit', 'Added test money', amount)
  return { ok: true, data: finalize(d), message: `${gbp(amount)} test money added.` }
}

export function withdraw(prev: UserData, amount: Pence): Result {
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Enter an amount above £0.' }
  if (amount > prev.wallet) return { ok: false, error: `You only have ${gbp(prev.wallet)} available.` }
  const d = clone(prev)
  d.wallet -= amount
  log(d, 'withdraw', 'Withdrew test money', -amount)
  return { ok: true, data: finalize(d), message: `${gbp(amount)} test money removed.` }
}

/* ------------------------------ Investing ------------------------------- */

export function raised(d: UserData, oppId: string): Pence {
  const o = getOpp(oppId)
  if (!o) return 0
  return Math.min(o.target, o.raisedSeed + (d.oppRaised[oppId] || 0))
}

export function invest(prev: UserData, oppId: string, amount: Pence): Result {
  const o = getOpp(oppId)
  if (!o) return { ok: false, error: 'That opportunity no longer exists.' }
  if (amount < MIN_INVEST) return { ok: false, error: 'The minimum is £1.' }
  if (amount > prev.wallet) return { ok: false, error: `Not enough test money. Your wallet has ${gbp(prev.wallet)}.` }
  const remaining = o.target - raised(prev, oppId)
  if (remaining <= 0) return { ok: false, error: 'This opportunity is fully funded.' }
  if (amount > remaining) return { ok: false, error: `Only ${gbp(remaining)} left to raise on this one.` }
  const d = clone(prev)
  d.wallet -= amount
  d.oppRaised[oppId] = (d.oppRaised[oppId] || 0) + amount
  d.investments.push({
    id: uid(),
    oppId,
    principal: amount,
    rate: o.rate,
    term: o.term,
    startMonth: d.month,
    monthsPaid: 0,
    principalReturned: 0,
    interestEarned: 0,
    lateMonths: 0,
    status: 'active',
  })
  markSaving(d)
  log(d, 'invest', `Invested in ${o.borrower}`, -amount, o.title)
  return { ok: true, data: finalize(d), message: `${gbp(amount)} invested.` }
}

export function projectedReturn(principal: Pence, rate: number, term: number): Pence {
  return Math.round((principal * rate * term) / 12)
}

/** Deterministic pseudo-random in [0,1) so a given month always plays out the same way. */
function chance(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return ((h >>> 0) % 10000) / 10000
}

/* -------------------------------- Credit -------------------------------- */

export function applyForCredit(prev: UserData): Result {
  if (activeDrawdown(prev)) return { ok: false, error: 'Repay your current drawdown before re-assessing your limit.' }
  const dec = decide(prev)
  const d = clone(prev)
  d.credit = {
    ...d.credit,
    status: dec.approved ? 'approved' : 'declined',
    limit: dec.limit,
    apr: dec.apr,
    decidedMonth: d.month,
    decidedScore: dec.score,
  }
  if (dec.approved) log(d, 'credit-approved', `Credit line approved: ${gbp(dec.limit)}`, undefined, `Trust Score ${dec.score}`)
  else log(d, 'credit-declined', 'Credit application not approved', undefined, dec.reasons.join(' '))
  return { ok: true, data: finalize(d) }
}

export function drawCredit(prev: UserData, amount: Pence, term: number): Result {
  if (prev.credit.status !== 'approved') return { ok: false, error: 'You need an approved credit line first.' }
  if (activeDrawdown(prev)) return { ok: false, error: 'You already have an active drawdown. Repay it first.' }
  if (![3, 6].includes(term)) return { ok: false, error: 'Choose a 3 or 6 month term.' }
  if (amount < 500) return { ok: false, error: 'The minimum drawdown is £5.' }
  if (amount > prev.credit.limit) return { ok: false, error: `Your limit is ${gbp(prev.credit.limit)}.` }
  if (prev.wallet + amount > MAX_WALLET) return { ok: false, error: `The test wallet is capped at ${gbp(MAX_WALLET)}.` }
  const d = clone(prev)
  const { total, schedule } = buildSchedule(amount, d.credit.apr, term, d.month)
  const dd: Drawdown = { id: uid(), principal: amount, apr: d.credit.apr, term, startMonth: d.month, totalRepayable: total, schedule, status: 'active' }
  d.credit.drawdowns.push(dd)
  d.wallet += amount
  log(d, 'credit-draw', 'Credit drawdown', amount, `${term} monthly instalments, ${gbp(total)} total`)
  return { ok: true, data: finalize(d), message: `${gbp(amount)} test credit added to your wallet.` }
}

function payInstalmentIn(d: UserData, dd: Drawdown): Pence {
  const inst = dd.schedule.find((i) => i.status === 'missed') || dd.schedule.find((i) => i.status === 'upcoming')
  if (!inst) return 0
  const due = inst.amount - inst.paid
  d.wallet -= due
  inst.paid = inst.amount
  inst.paidMonth = d.month
  inst.status = inst.status === 'missed' ? 'paid-late' : 'paid'
  if (dd.schedule.every((i) => i.paid >= i.amount)) dd.status = 'repaid'
  return due
}

export function nextDue(dd: Drawdown) {
  return dd.schedule.find((i) => i.status === 'missed') || dd.schedule.find((i) => i.status === 'upcoming')
}

export function repayNext(prev: UserData): Result {
  const dd0 = activeDrawdown(prev)
  if (!dd0) return { ok: false, error: 'Nothing to repay.' }
  const inst = nextDue(dd0)!
  const due = inst.amount - inst.paid
  if (due > prev.wallet) return { ok: false, error: `You need ${gbp(due)} but your wallet has ${gbp(prev.wallet)}. Add test money first.` }
  const d = clone(prev)
  const dd = activeDrawdown(d)!
  const wasMissed = inst.status === 'missed'
  const paid = payInstalmentIn(d, dd)
  log(d, 'credit-repay', `Repaid instalment ${inst.n} of ${dd.term}${wasMissed ? ' (late)' : ''}`, -paid)
  if (dd.status === 'repaid') log(d, 'credit-repay', 'Drawdown fully repaid', undefined, 'Your credit line is available again.')
  return { ok: true, data: finalize(d), message: dd.status === 'repaid' ? 'Fully repaid. Nice work!' : `Instalment ${inst.n} paid.` }
}

/** Early settlement: remaining principal plus interest only on instalments already due. */
export function settlementAmount(d: UserData, dd: Drawdown): Pence {
  const interestPer = (dd.totalRepayable - dd.principal) / dd.term
  const owed = dd.schedule.reduce((a, i) => {
    const left = i.amount - i.paid
    if (left <= 0) return a
    const rebate = i.dueMonth > d.month ? interestPer : 0
    return a + left - rebate
  }, 0)
  return Math.max(0, Math.round(owed))
}

export function settleInFull(prev: UserData): Result {
  const dd0 = activeDrawdown(prev)
  if (!dd0) return { ok: false, error: 'Nothing to repay.' }
  const amt = settlementAmount(prev, dd0)
  if (amt > prev.wallet) return { ok: false, error: `Settling needs ${gbp(amt)} but your wallet has ${gbp(prev.wallet)}.` }
  const d = clone(prev)
  const dd = activeDrawdown(d)!
  d.wallet -= amt
  for (const i of dd.schedule) {
    if (i.paid >= i.amount) continue
    i.status = i.status === 'missed' ? 'paid-late' : 'paid'
    i.paid = i.amount
    i.paidMonth = d.month
  }
  dd.status = 'repaid'
  log(d, 'credit-repay', 'Settled drawdown early', -amt, `Saved ${gbp(outstanding(dd0) - amt)} in future interest`)
  return { ok: true, data: finalize(d), message: 'Drawdown settled in full.' }
}

/* --------------------------- Simulate a month --------------------------- */

export function advanceMonth(prev: UserData): Result {
  const d = clone(prev)
  // 1) Autopay or mark missed: anything due in the month that is ending.
  for (const dd of d.credit.drawdowns.filter((x) => x.status === 'active')) {
    for (const inst of dd.schedule) {
      if (inst.status !== 'upcoming' || inst.dueMonth > d.month) continue
      const due = inst.amount - inst.paid
      if (d.settings.autopay && d.wallet >= due) {
        d.wallet -= due
        inst.paid = inst.amount
        inst.paidMonth = d.month
        inst.status = 'paid'
        log(d, 'credit-repay', `Autopaid instalment ${inst.n} of ${dd.term}`, -due)
      } else {
        inst.status = 'missed'
        log(d, 'credit-missed', `Missed instalment ${inst.n} of ${dd.term}`, undefined, `${gbp(due)} is now overdue. Pay it to limit the Trust Score impact.`)
      }
    }
    if (dd.schedule.every((i) => i.paid >= i.amount)) dd.status = 'repaid'
  }

  d.month += 1
  log(d, 'month', `Simulated month ${d.month} began`)

  // 2) Investment repayments for the new month.
  let returned = 0
  for (const inv of d.investments.filter((x) => x.status === 'active')) {
    const o = getOpp(inv.oppId)
    const owed = Math.min(inv.term, d.month - inv.startMonth) - inv.monthsPaid
    if (owed <= 0) continue
    const late = o ? chance(`${inv.id}:${d.month}`) < BAND_INFO[o.band].lateChance : false
    if (late) {
      inv.lateMonths += 1
      log(d, 'late', `Late repayment: ${o?.borrower ?? 'borrower'}`, undefined, 'Simulated: this month will be caught up later.')
      continue
    }
    let paid = 0
    for (let k = 0; k < owed; k++) {
      const isLast = inv.monthsPaid === inv.term - 1
      const prin = isLast ? inv.principal - inv.principalReturned : Math.floor(inv.principal / inv.term)
      const totalInterest = projectedReturn(inv.principal, inv.rate, inv.term)
      const int = isLast ? totalInterest - inv.interestEarned : Math.floor(totalInterest / inv.term)
      inv.principalReturned += prin
      inv.interestEarned += int
      inv.monthsPaid += 1
      paid += prin + int
    }
    if (inv.monthsPaid >= inv.term) inv.status = 'completed'
    d.wallet += paid
    returned += paid
    log(d, 'return', `Repayment from ${o?.borrower ?? 'borrower'}${inv.status === 'completed' ? ' (final)' : ''}`, paid)
  }
  return { ok: true, data: finalize(d), message: returned ? `Month ${d.month}: ${gbp(returned)} returned to your wallet.` : `Moved to month ${d.month}.` }
}
