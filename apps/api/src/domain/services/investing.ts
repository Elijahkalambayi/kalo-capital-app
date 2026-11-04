import type { InvestBody, OpportunityDTO } from '@kalo/shared'
import { BAND_INFO, LIMITS, formatMoney, projectedInterest } from '@kalo/shared'
import { AppError, insufficientFunds, invalidState } from '../../http/errors'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { postEntry, transfer, userAccount } from '../ledger/ledger'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { liveProviders } from './providers'

interface OpportunityRow {
  id: string
  template_id: string
  round: number
  title: string
  borrower: string
  category: string
  location: string
  summary: string
  purpose: string
  currency: 'GBP' | 'USD'
  target: number
  raised: number
  rate_bps: number
  term: number
  band: 'A' | 'B' | 'C'
  emoji: string
  status: 'open' | 'funded'
  my_invested: number
}

const toDTO = (o: OpportunityRow): OpportunityDTO => ({
  id: o.id,
  round: o.round,
  title: o.title,
  borrower: o.borrower,
  category: o.category,
  location: o.location,
  summary: o.summary,
  purpose: o.purpose,
  currency: o.currency,
  target: o.target,
  raised: o.raised,
  remaining: Math.max(0, o.target - o.raised),
  rateBps: o.rate_bps,
  term: o.term,
  band: o.band,
  bandLabel: BAND_INFO[o.band].label,
  bandDescription: BAND_INFO[o.band].description,
  emoji: o.emoji,
  status: o.status,
  myInvested: o.my_invested,
})

/** Open opportunities plus any the person already holds. */
export async function listOpportunities(deps: Deps, userId: string): Promise<OpportunityDTO[]> {
  const { results } = await deps.db
    .prepare(
      `SELECT o.*, COALESCE((SELECT SUM(principal) FROM investments i WHERE i.opportunity_id = o.id AND i.user_id = ? AND i.status <> 'closed'), 0) AS my_invested
       FROM opportunities o
       WHERE o.status = 'open' OR EXISTS (SELECT 1 FROM investments i WHERE i.opportunity_id = o.id AND i.user_id = ? AND i.status = 'active')
       ORDER BY o.status, o.band, o.rate_bps`,
    )
    .bind(userId, userId)
    .all<OpportunityRow>()
  return results.map(toDTO)
}

export async function invest(deps: Deps, userId: string, body: InvestBody, meta: RequestMeta, idem: IdempotencyContext) {
  const providers = liveProviders(deps)
  return runUserMutation(deps, userId, idem, async (snap, batch, now): Promise<MutationOutcome<{ investmentId: string; opportunity: OpportunityDTO }>> => {
    const u = snap.user
    if (u.onboarded !== 1) throw invalidState('Finish onboarding before investing.')
    const cur = u.currency
    if (body.currency !== cur) throw new AppError('validation_failed', `Only ${cur} is enabled.`, { fields: { currency: 'Unsupported currency.' } })
    const opp = await deps.db.prepare('SELECT *, 0 AS my_invested FROM opportunities WHERE id = ?').bind(body.opportunityId).first<OpportunityRow>()
    if (!opp) throw new AppError('not_found', 'That opportunity no longer exists.')
    if (opp.status !== 'open') throw new AppError('opportunity_unavailable', 'This opportunity is fully funded. A new round will be listed shortly.')
    const remaining = opp.target - opp.raised
    const amount = body.amount
    if (amount < LIMITS.minInvestment) throw new AppError('limit_exceeded', `The minimum investment is ${formatMoney(LIMITS.minInvestment, cur)}.`)
    if (amount > remaining) throw new AppError('limit_exceeded', `Only ${formatMoney(remaining, cur)} is left to fund in this opportunity.`)
    if (amount > snap.balances.wallet) throw insufficientFunds(`You have ${formatMoney(snap.balances.wallet, cur)} available to invest.`)

    // Atomic funding: a closed or overfunded opportunity trips ck_opportunity_not_overfunded and rolls back the batch.
    batch.add(
      `UPDATE opportunities SET
         raised = raised + CASE WHEN status = 'open' THEN ? ELSE 1000000000000000 END,
         status = CASE WHEN raised + ? >= target THEN 'funded' ELSE status END
       WHERE id = ?`,
      amount,
      amount,
      opp.id,
    )
    // If that filled it, list the next round right away so there is always something to invest in.
    batch.add(
      `INSERT OR IGNORE INTO opportunities (id, template_id, round, title, borrower, category, location, summary, purpose, currency, target, raised, rate_bps, term, band, emoji, status, created_at)
       SELECT template_id || '-r' || (round + 1), template_id, round + 1, title, borrower, category, location, summary, purpose, currency, target, target / 10, rate_bps, term, band, emoji, 'open', ?
       FROM opportunities WHERE id = ? AND status = 'funded'`,
      now,
      opp.id,
    )
    const investmentId = newId('inv')
    const entry = postEntry(batch, {
      kind: 'investment',
      description: `Invested in ${opp.title}`,
      currency: cur,
      userId,
      simMonth: u.sim_month,
      idempotencyKey: idem.key,
      now,
      postings: transfer(userAccount(userId, 'wallet', cur), userAccount(userId, 'invested', cur), amount),
    })
    batch.add(
      `INSERT INTO investments (id, user_id, opportunity_id, currency, principal, rate_bps, term, band, start_month, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      investmentId,
      userId,
      opp.id,
      cur,
      amount,
      opp.rate_bps,
      opp.term,
      opp.band,
      u.sim_month,
      now,
    )
    batch.add('INSERT OR IGNORE INTO saving_months (user_id, month) VALUES (?, ?)', userId, u.sim_month)
    new ActivityWriter(batch, userId, now, cur).add(u.sim_month, 'invest', `Invested in ${opp.borrower}`, opp.title, -amount, entry)
    enqueue(batch, {
      topic: 'investments.place',
      payload: { investmentId, userId, opportunityId: opp.id, amount, provider: providers.name },
      idempotencyKey: `investments.place:${investmentId}`,
      now,
    })
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'investment.create',
      target: investmentId,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { opportunityId: opp.id, amount },
      now,
    })
    const projected = projectedInterest(amount, opp.rate_bps, opp.term)
    const after = { ...opp, raised: opp.raised + amount, status: opp.raised + amount >= opp.target ? ('funded' as const) : opp.status, my_invested: amount }
    return {
      result: { investmentId, opportunity: toDTO(after) },
      message: `Invested ${formatMoney(amount, cur)} in ${opp.borrower}. Projected interest ${formatMoney(projected, cur)} over ${opp.term} months.`,
      status: 201,
    }
  })
}
