import type { InstalmentStatus } from '@kalo/shared'
import { formatMoney, isLateThisMonth, monthlyRepayment, simulatedMonthLabel, trustScore } from '@kalo/shared'
import { invalidState } from '../../http/errors'
import type { Deps } from '../deps'
import type { Posting } from '../ledger/ledger'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { settleEarnedPayday } from './earned'
import { releasePotPrincipal } from './pot'
import { repayInstalment } from './credit'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { liveProviders } from './providers'
import { activeDrawdown, trustInputOf } from './snapshot'

export const MAX_SIM_MONTH = 240

export interface AdvanceSummary {
  month: number
  label: string
  repaymentsReceived: number
  lateInvestments: number
  instalmentsAutopaid: number
  instalmentsMissed: number
  score: number
  scoreChange: number
}

/**
 * Moves the person's simulated clock forward one month, deterministically:
 *  1. Instalments due by the end of this month are autopaid (if on and affordable) or marked missed.
 *  2. Each active investment receives its monthly principal + interest, unless the
 *     borrower is late this month (deterministic per investment-month); late months catch up next time.
 *  3. The Trust Score is snapshotted for the history chart.
 */
export async function advanceMonth(deps: Deps, userId: string, meta: RequestMeta, idem: IdempotencyContext | null) {
  liveProviders(deps)
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<AdvanceSummary> => {
    const u = snap.user
    if (u.onboarded !== 1) throw invalidState('Finish onboarding first.')
    if (u.sim_month >= MAX_SIM_MONTH) throw invalidState('The simulation has reached its 20-year limit. Reset the demo to start again.')
    const cur = u.currency
    const month = u.sim_month
    const next = month + 1
    const activity = new ActivityWriter(batch, userId, now, cur)
    const before = trustScore(trustInputOf(snap))
    let wallet = snap.balances.wallet
    let autopaid = 0
    let missed = 0
    const statusAfter = new Map<string, InstalmentStatus>()

    // 1. Credit instalments that fall due.
    const d = activeDrawdown(snap)
    if (d) {
      const due = snap.instalments.filter((i) => i.drawdown_id === d.id && i.status === 'upcoming' && i.due_month <= month)
      for (const i of due) {
        const owed = i.amount - i.paid
        if (u.autopay === 1 && wallet >= owed) {
          const r = repayInstalment(batch, snap, d, i, month, now, activity, { auto: true, idempotencyKey: null })
          statusAfter.set(`${i.drawdown_id}:${i.n}`, r.status)
          wallet -= owed
          autopaid++
        } else {
          batch.add("UPDATE instalments SET status = 'missed' WHERE drawdown_id = ? AND n = ? AND status = 'upcoming'", i.drawdown_id, i.n)
          statusAfter.set(`${i.drawdown_id}:${i.n}`, 'missed')
          activity.add(month, 'credit_missed', `Missed instalment ${i.n}`, `${formatMoney(owed, cur)} is overdue. Repay it to stop the Kalo score penalty.`)
          missed++
        }
      }
      const unpaid = snap.instalments
        .filter((i) => i.drawdown_id === d.id)
        .filter((i) => {
          const s = statusAfter.get(`${i.drawdown_id}:${i.n}`) ?? i.status
          return s !== 'paid' && s !== 'paid_late'
        })
      if (unpaid.length === 0) batch.add("UPDATE drawdowns SET status = 'repaid' WHERE id = ? AND status = 'active'", d.id)
    }

    if (snap.workLink) settleEarnedPayday(batch, snap.workLink, userId, cur, month, now, activity)
    batch.add('UPDATE users SET sim_month = ? WHERE id = ?', next, userId)

    // 2. Investment repayments.
    let received = 0
    let late = 0
    for (const inv of snap.investments.filter((i) => i.status === 'active')) {
      const scheduled = Math.min(inv.term, next - inv.start_month)
      let owedMonths = scheduled - inv.months_paid
      if (owedMonths <= 0) continue
      // Late this month: nothing arrives; it is caught up next month. Never late past the end of the term + 1.
      if (isLateThisMonth(inv.id, next, inv.band) && next - inv.start_month <= inv.term) {
        batch.add('UPDATE investments SET late_months = late_months + 1 WHERE id = ?', inv.id)
        activity.add(next, 'late', 'A verified shift payment is late this month', 'It usually catches up next month. No worker is named.')
        late++
        continue
      }
      let state = {
        principal: inv.principal,
        rateBps: inv.rate_bps,
        term: inv.term,
        monthsPaid: inv.months_paid,
        principalReturned: inv.principal_returned,
        interestEarned: inv.interest_earned,
      }
      let gotPrincipal = 0
      let gotInterest = 0
      while (owedMonths-- > 0) {
        const r = monthlyRepayment(state)
        gotPrincipal += r.principal
        gotInterest += r.interest
        state = {
          ...state,
          monthsPaid: state.monthsPaid + 1,
          principalReturned: state.principalReturned + r.principal,
          interestEarned: state.interestEarned + r.interest,
        }
      }
      const total = gotPrincipal + gotInterest
      if (total <= 0) continue
      const postings: Posting[] = [{ account: userAccount(userId, 'wallet', cur), amount: total }]
      if (gotPrincipal > 0) postings.push({ account: userAccount(userId, 'invested', cur), amount: -gotPrincipal })
      if (gotInterest > 0) postings.push({ account: systemAccount('borrower_interest', cur), amount: -gotInterest })
      const entry = postEntry(batch, {
        kind: 'investment_repayment',
        description: `Kalo Pot return`,
        currency: cur,
        userId,
        simMonth: next,
        now,
        postings,
      })
      const done = state.monthsPaid >= inv.term
      batch.add(
        'UPDATE investments SET months_paid = ?, principal_returned = ?, interest_earned = ?, status = ? WHERE id = ?',
        state.monthsPaid,
        state.principalReturned,
        state.interestEarned,
        done ? 'completed' : 'active',
        inv.id,
      )
      // Returned principal leaves the pot: the lender now holds that cash in their wallet.
      releasePotPrincipal(batch, cur, gotPrincipal, now, userId, next, 'Principal released from the Kalo Pot')
      activity.add(
        next,
        'return',
        `${done ? 'Final Kalo Pot return' : 'Kalo Pot return'}`,
        `Includes ${formatMoney(gotInterest, cur)} estimated return funded by capped draw fees. Not guaranteed.`,
        total,
        entry,
      )
      received += total
      wallet += total
    }

    // 3. Score snapshot for the new month.
    const statuses = snap.instalments.map((i) => statusAfter.get(`${i.drawdown_id}:${i.n}`) ?? i.status)
    const stillActive = d !== null && statuses.some((s, idx) => snap.instalments[idx]?.drawdown_id === d.id && (s === 'upcoming' || s === 'missed'))
    const score = trustScore(trustInputOf(snap, { month: next, instalmentStatuses: statuses, hasActiveDrawdown: stillActive }))
    batch.add('INSERT OR REPLACE INTO score_history (user_id, month, score) VALUES (?, ?, ?)', userId, next, score)
    const label = simulatedMonthLabel(u.sim_epoch, next, false)
    activity.add(next, 'month', `Moved to ${label}`, 'Demo month moved on. Payday amounts and any pot share are applied. Returns are not guaranteed.')
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'simulation.advance_month',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { month: next },
      now,
    })
    const parts = [`Welcome to ${label}.`]
    if (received) parts.push(`${formatMoney(received, cur)} in repayments arrived.`)
    if (autopaid) parts.push(`Autopay paid ${autopaid} instalment${autopaid > 1 ? 's' : ''}.`)
    if (missed) parts.push(`${missed} instalment${missed > 1 ? 's were' : ' was'} missed.`)
    return {
      result: {
        month: next,
        label,
        repaymentsReceived: received,
        lateInvestments: late,
        instalmentsAutopaid: autopaid,
        instalmentsMissed: missed,
        score,
        scoreChange: score - before,
      },
      message: parts.join(' '),
    }
  })
}
