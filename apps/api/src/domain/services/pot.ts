import type { Currency, PotDTO, PotMix, PotTopUpBody } from '@kalo/shared'
import {
  LIMITS,
  POT_MIX_CATEGORY,
  POT_MIX_OPPORTUNITY,
  POT_MIX_RATES,
  POT_SEED_LIQUIDITY,
  formatMoney,
  mixFromRisk,
  potStats,
  spreadWorkerDraws,
} from '@kalo/shared'
import { AppError, insufficientFunds, invalidState } from '../../http/errors'
import type { Batch } from '../../infra/db'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import type { Posting } from '../ledger/ledger'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { liveProviders } from './providers'
import type { UserSnapshot } from './snapshot'

export interface PotRowStats {
  availableCash: number
  utilised: number
  lenderPrincipal: number
}

/** Live pot cash, outstanding loan book, and lender principal still in the pot. */
export async function loadPotStats(db: D1Database, currency: Currency): Promise<PotRowStats> {
  const cash = await db
    .prepare('SELECT COALESCE(balance, 0) AS n FROM ledger_accounts WHERE id = ?')
    .bind(systemAccount('kalo_pot', currency))
    .first<{ n: number }>()
  const utilised = await db
    .prepare('SELECT COALESCE(balance, 0) AS n FROM ledger_accounts WHERE id = ?')
    .bind(systemAccount('loan_book', currency))
    .first<{ n: number }>()
  const lenders = await db
    .prepare("SELECT COALESCE(SUM(principal - principal_returned), 0) AS n FROM investments WHERE currency = ? AND status = 'active'")
    .bind(currency)
    .first<{ n: number }>()
  return { availableCash: cash?.n ?? 0, utilised: utilised?.n ?? 0, lenderPrincipal: lenders?.n ?? 0 }
}

export function toPotDTO(stats: PotRowStats, snap: Pick<UserSnapshot, 'user' | 'investments'>): PotDTO {
  const mix = mixFromRisk(snap.user.risk)
  const rates = POT_MIX_RATES[mix]
  const myContribution = snap.investments.filter((i) => i.status === 'active').reduce((a, i) => a + (i.principal - i.principal_returned), 0)
  return {
    ...potStats({
      availableCash: stats.availableCash,
      utilised: stats.utilised,
      lenderPrincipal: stats.lenderPrincipal,
      seedLiquidity: POT_SEED_LIQUIDITY,
    }),
    targetRateMinBps: rates.minBps,
    targetRateMaxBps: rates.maxBps,
    myContribution,
    myRisk: snap.user.risk,
    myMix: mix,
    seedLiquidity: POT_SEED_LIQUIDITY,
    returnFundedBy: 'capped_draw_fees',
    lenderFeeSharePercent: 70,
    kaloFeeSharePercent: 30,
    returnWindow: '1 to 2 months',
  }
}

/**
 * Move principal back into the pot when a lender's holding returns capital,
 * or when a demo reset / account close writes the holding off.
 */
export function releasePotPrincipal(batch: Batch, currency: Currency, amount: number, now: number, userId: string, simMonth: number, description: string) {
  if (amount <= 0) return
  postEntry(batch, {
    kind: 'pot_release',
    description,
    currency,
    userId,
    simMonth,
    now,
    postings: [
      { account: systemAccount('pot_claims', currency), amount },
      { account: systemAccount('kalo_pot', currency), amount: -amount },
    ],
  })
}

/** Return drawn principal to the pot when a borrower repays capital. */
export function restorePotPrincipal(batch: Batch, currency: Currency, amount: number, now: number, userId: string, simMonth: number, description: string) {
  if (amount <= 0) return
  postEntry(batch, {
    kind: 'credit_repayment',
    description,
    currency,
    userId,
    simMonth,
    now,
    postings: [
      { account: systemAccount('kalo_pot', currency), amount },
      { account: systemAccount('loan_book', currency), amount: -amount },
    ],
  })
}

function resolveMix(body: PotTopUpBody, risk: UserSnapshot['user']['risk']): PotMix {
  if (body.mix) return body.mix
  if (body.risk) return mixFromRisk(body.risk)
  return mixFromRisk(risk)
}

/**
 * Put money into the always-on Kalo Pot. Funds leave the wallet immediately.
 * The response describes anonymised worker-draw diversification only — never a person.
 */
export async function topUpPot(deps: Deps, userId: string, body: PotTopUpBody, meta: RequestMeta, idem: IdempotencyContext) {
  const providers = liveProviders(deps)
  return runUserMutation(
    deps,
    userId,
    idem,
    async (snap, batch, now): Promise<MutationOutcome<{ amount: number; mix: PotMix; spread: ReturnType<typeof spreadWorkerDraws> }>> => {
      const u = snap.user
      if (u.onboarded !== 1) throw invalidState('Finish onboarding before putting money in.')
      const cur = u.currency
      if (body.currency !== cur) throw new AppError('validation_failed', `Only ${cur} is enabled.`, { fields: { currency: 'Unsupported currency.' } })
      const amount = body.amount
      if (amount < LIMITS.minInvestment) throw new AppError('limit_exceeded', `The minimum put-in is ${formatMoney(LIMITS.minInvestment, cur)}.`)
      if (amount > snap.balances.wallet) throw insufficientFunds(`You have ${formatMoney(snap.balances.wallet, cur)} available to put in.`)

      const mix = resolveMix(body, u.risk)
      const opportunityId = POT_MIX_OPPORTUNITY[mix]
      const book = await deps.db
        .prepare('SELECT id, rate_bps, term, band FROM opportunities WHERE id = ?')
        .bind(opportunityId)
        .first<{ id: string; rate_bps: number; term: number; band: 'A' | 'B' | 'C' }>()
      if (!book) throw new AppError('not_found', 'The Kalo Pot is not available right now.')

      const investmentId = newId('inv')
      batch.add(
        `INSERT INTO investments (id, user_id, opportunity_id, currency, principal, rate_bps, term, band, start_month, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        investmentId,
        userId,
        book.id,
        cur,
        amount,
        POT_MIX_RATES[mix].bookBps,
        book.term,
        book.band,
        u.sim_month,
        now,
      )
      batch.add('UPDATE opportunities SET raised = raised + ? WHERE id = ?', amount, book.id)
      enqueue(batch, {
        topic: 'investments.place',
        payload: { investmentId, userId, opportunityId: book.id, amount, provider: providers.name },
        idempotencyKey: `investments.place:${investmentId}`,
        now,
      })

      const postings: Posting[] = [
        { account: userAccount(userId, 'wallet', cur), amount: -amount },
        { account: userAccount(userId, 'invested', cur), amount },
        { account: systemAccount('kalo_pot', cur), amount },
        { account: systemAccount('pot_claims', cur), amount: -amount },
      ]
      const entry = postEntry(batch, {
        kind: 'pot_topup',
        description: `Kalo Pot put-in ${formatMoney(amount, cur)}`,
        currency: cur,
        userId,
        simMonth: u.sim_month,
        idempotencyKey: idem.key,
        now,
        postings,
      })
      const spread = spreadWorkerDraws(amount, cur)
      batch.add('INSERT OR IGNORE INTO saving_months (user_id, month) VALUES (?, ?)', userId, u.sim_month)
      new ActivityWriter(batch, userId, now, cur).add(
        u.sim_month,
        'pot_topup',
        'Put in to the private pot',
        `${POT_MIX_CATEGORY[mix]}. ${spread.label}`,
        -amount,
        entry,
      )
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'pot.topup',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { amount, mix, draws: spread.drawCount },
        now,
      })
      return {
        result: { amount, mix, spread },
        message: `${formatMoney(amount, cur)} went into the private pot. ${spread.label}.`,
        status: 201,
      }
    },
  )
}
