import type { InvestBody, OpportunityDTO } from '@kalo/shared'
import { BAND_INFO, LIMITS, formatMoney, loanDisplayTitle, projectedInterest, verifiedPoolLabel } from '@kalo/shared'
import { AppError, insufficientFunds, invalidState } from '../../http/errors'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import type { Posting } from '../ledger/ledger'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { liveProviders } from './providers'

interface OpportunityRow {
  id: string
  template_id: string
  round: number
  public_ref: string
  title: string
  category: string
  summary: string
  purpose: string
  currency: 'GBP' | 'USD'
  target: number
  raised: number
  rate_bps: number
  term: number
  band: 'A' | 'B' | 'C'
  kyc_verified: number
  affordability_verified: number
  status: 'open' | 'funded'
  my_invested: number
}

/** Map a stored loan to the lender DTO. Borrower name and location are never copied. */
export const toOpportunityDTO = (o: OpportunityRow): OpportunityDTO => ({
  id: o.id,
  round: o.round,
  publicRef: o.public_ref,
  title: loanDisplayTitle(o.public_ref || o.id, o.round, o.category),
  poolLabel: verifiedPoolLabel(o.band),
  category: o.category,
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
  kycVerified: o.kyc_verified === 1,
  affordabilityVerified: o.affordability_verified === 1,
  status: o.status,
  myInvested: o.my_invested,
})

const OPP_SELECT = `SELECT o.id, o.template_id, o.round, o.public_ref, o.title, o.category, o.summary, o.purpose, o.currency,
  o.target, o.raised, o.rate_bps, o.term, o.band, o.kyc_verified, o.affordability_verified, o.status`

/**
 * Lender clients no longer browse individual loans. The shared pot is the only
 * put-in surface, so this listing stays empty and cannot leak a loan book.
 */
export async function listOpportunities(_deps: Deps, _userId: string): Promise<OpportunityDTO[]> {
  return []
}

/**
 * Optional single-loan lend. Still blindfolded: activity and messages use the
 * public loan reference only. The primary path is pot top-up.
 */
export async function invest(deps: Deps, userId: string, body: InvestBody, meta: RequestMeta, idem: IdempotencyContext) {
  const providers = liveProviders(deps)
  return runUserMutation(deps, userId, idem, async (snap, batch, now): Promise<MutationOutcome<{ investmentId: string; opportunity: OpportunityDTO }>> => {
    const u = snap.user
    if (u.onboarded !== 1) throw invalidState('Finish onboarding before lending.')
    const cur = u.currency
    if (body.currency !== cur) throw new AppError('validation_failed', `Only ${cur} is enabled.`, { fields: { currency: 'Unsupported currency.' } })
    const opp = await deps.db.prepare(`${OPP_SELECT}, 0 AS my_invested FROM opportunities o WHERE o.id = ?`).bind(body.opportunityId).first<OpportunityRow>()
    if (!opp) throw new AppError('not_found', 'That loan is no longer listed.')
    if (opp.status !== 'open') throw new AppError('opportunity_unavailable', 'This loan is fully funded. A new round will be listed shortly.')
    const remaining = opp.target - opp.raised
    const amount = body.amount
    if (amount < LIMITS.minInvestment) throw new AppError('limit_exceeded', `The minimum top-up is ${formatMoney(LIMITS.minInvestment, cur)}.`)
    if (amount > remaining) throw new AppError('limit_exceeded', `Only ${formatMoney(remaining, cur)} is left to fund on this loan.`)
    if (amount > snap.balances.wallet) throw insufficientFunds(`You have ${formatMoney(snap.balances.wallet, cur)} available to lend.`)

    batch.add(
      `UPDATE opportunities SET
         raised = raised + CASE WHEN status = 'open' THEN ? ELSE 1000000000000000 END,
         status = CASE WHEN raised + ? >= target THEN 'funded' ELSE status END
       WHERE id = ?`,
      amount,
      amount,
      opp.id,
    )
    batch.add(
      `INSERT OR IGNORE INTO opportunities (id, template_id, round, title, borrower, category, location, summary, purpose, currency, target, raised, rate_bps, term, band, emoji, status, created_at, public_ref, kyc_verified, affordability_verified)
       SELECT template_id || '-r' || (round + 1), template_id, round + 1,
              CASE WHEN category = 'Payroll-Backed Earned Wages' THEN 'Payroll-Backed Earned Wages · Verified Hours' WHEN round + 1 > 1 THEN 'Loan #' || public_ref || ' · R' || (round + 1) ELSE 'Loan #' || public_ref END,
              'Verified borrower', category, '', summary, purpose, currency, target, target / 10, rate_bps, term, band, '', 'open', ?, public_ref, kyc_verified, affordability_verified
       FROM opportunities WHERE id = ? AND status = 'funded'`,
      now,
      opp.id,
    )
    const investmentId = newId('inv')
    const title = loanDisplayTitle(opp.public_ref, opp.round, opp.category)
    const postings: Posting[] = [
      { account: userAccount(userId, 'wallet', cur), amount: -amount },
      { account: userAccount(userId, 'invested', cur), amount },
      { account: systemAccount('kalo_pot', cur), amount },
      { account: systemAccount('pot_claims', cur), amount: -amount },
    ]
    const entry = postEntry(batch, {
      kind: 'investment',
      description: `Lent to ${title}`,
      currency: cur,
      userId,
      simMonth: u.sim_month,
      idempotencyKey: idem.key,
      now,
      postings,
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
    new ActivityWriter(batch, userId, now, cur).add(u.sim_month, 'invest', `Lent to ${title}`, opp.category, -amount, entry)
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
      result: { investmentId, opportunity: toOpportunityDTO(after) },
      message: `Lent ${formatMoney(amount, cur)} to ${title}. Estimated interest ${formatMoney(projected, cur)} over ${opp.term} months — not a guaranteed return.`,
      status: 201,
    }
  })
}
