import type {
  MarketplaceCategory,
  MarketplaceHoldingDTO,
  MarketplaceListingBody,
  MarketplaceListingPatchBody,
  MarketplacePartnerDTO,
  MarketplacePayBody,
  MarketplaceProductDTO,
} from '@kalo/shared'
import {
  LIMITS,
  MARKETPLACE_CATEGORY_LABEL,
  formatMoney,
  listingCopyProblem,
  logoInitials,
  marketplaceDisclaimers,
  marketplaceFee,
  marketplaceNet,
} from '@kalo/shared'
import { AppError, insufficientFunds, invalidState, notFound } from '../../http/errors'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import type { Posting } from '../ledger/ledger'
import { postEntry, systemAccount, userAccount } from '../ledger/ledger'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import type { UserSnapshot } from './snapshot'

export interface MarketplaceProductRow {
  id: string
  partner_id: string
  partner_name: string
  category: MarketplaceCategory
  name: string
  description: string
  min_amount: number
  fee_bps: number
  fee_flat: number
  cost_label: string
  key_terms: string
  badge: 'Sponsored' | 'Partner'
  illustrative_note: string | null
  status: 'draft' | 'published'
}

export interface MarketplaceHoldingRow {
  id: string
  product_id: string
  product_name: string
  partner_name: string
  category: MarketplaceCategory
  amount: number
  fee: number
  created_at: number
}

export interface MarketplacePartnerRow {
  id: string
  name: string
  access_code: string
}

const PRODUCT_SELECT = `SELECT p.id, p.partner_id, pt.name AS partner_name, p.category, p.name, p.description, p.min_amount, p.fee_bps, p.fee_flat,
  p.cost_label, p.key_terms, p.badge, p.illustrative_note, p.status
  FROM marketplace_products p JOIN marketplace_partners pt ON pt.id = p.partner_id`

export function toProductDTO(row: MarketplaceProductRow): MarketplaceProductDTO {
  return {
    id: row.id,
    partnerId: row.partner_id,
    partnerName: row.partner_name,
    logoInitials: logoInitials(row.partner_name),
    category: row.category,
    categoryLabel: MARKETPLACE_CATEGORY_LABEL[row.category] ?? row.category,
    name: row.name,
    description: row.description,
    minAmount: row.min_amount,
    feeBps: row.fee_bps,
    feeFlat: row.fee_flat,
    costLabel: row.cost_label,
    keyTerms: JSON.parse(row.key_terms) as string[],
    badge: row.badge,
    demo: true,
    disclaimers: [...marketplaceDisclaimers(row.category)],
    illustrativeNote: row.illustrative_note,
    status: row.status,
  }
}

export function toHoldingsDTO(rows: MarketplaceHoldingRow[]): MarketplaceHoldingDTO[] {
  const byProduct = new Map<string, MarketplaceHoldingDTO>()
  for (const row of rows) {
    const cur = byProduct.get(row.product_id)
    if (!cur) {
      byProduct.set(row.product_id, {
        id: row.id,
        productId: row.product_id,
        productName: row.product_name,
        partnerName: row.partner_name,
        category: row.category,
        categoryLabel: MARKETPLACE_CATEGORY_LABEL[row.category] ?? row.category,
        amountPaid: row.amount,
        feesPaid: row.fee,
        payments: 1,
        lastPaidAt: row.created_at,
      })
    } else {
      cur.amountPaid += row.amount
      cur.feesPaid += row.fee
      cur.payments += 1
      if (row.created_at > cur.lastPaidAt) cur.lastPaidAt = row.created_at
    }
  }
  return [...byProduct.values()]
}

export async function listPublishedProducts(deps: Deps, category?: string): Promise<MarketplaceProductDTO[]> {
  const sql = category
    ? `${PRODUCT_SELECT} WHERE p.status = 'published' AND p.category = ? ORDER BY p.name`
    : `${PRODUCT_SELECT} WHERE p.status = 'published' ORDER BY CASE p.category WHEN 'investment' THEN 0 WHEN 'insurance' THEN 1 ELSE 2 END, p.name`
  const stmt = category ? deps.db.prepare(sql).bind(category) : deps.db.prepare(sql)
  const { results } = await stmt.all<MarketplaceProductRow>()
  return (results ?? []).map(toProductDTO)
}

export async function getPublishedProduct(deps: Deps, id: string): Promise<MarketplaceProductDTO> {
  const row = await deps.db.prepare(`${PRODUCT_SELECT} WHERE p.id = ? AND p.status = 'published'`).bind(id).first<MarketplaceProductRow>()
  if (!row) throw notFound('Listing')
  return toProductDTO(row)
}

export async function findPartnerByCode(deps: Deps, code: string): Promise<MarketplacePartnerRow> {
  const row = await deps.db
    .prepare('SELECT id, name, access_code FROM marketplace_partners WHERE access_code = ?')
    .bind(code.trim().toUpperCase())
    .first<MarketplacePartnerRow>()
  if (!row) throw new AppError('forbidden', 'That demo partner code is not right.')
  return row
}

export function toPartnerDTO(row: MarketplacePartnerRow): MarketplacePartnerDTO {
  return { id: row.id, name: row.name, logoInitials: logoInitials(row.name), demoCodeHint: row.access_code }
}

export async function listPartnerProducts(deps: Deps, partnerId: string): Promise<MarketplaceProductDTO[]> {
  const { results } = await deps.db
    .prepare(`${PRODUCT_SELECT} WHERE p.partner_id = ? ORDER BY p.updated_at DESC, p.name`)
    .bind(partnerId)
    .all<MarketplaceProductRow>()
  return (results ?? []).map(toProductDTO)
}

function assertListingCopy(body: Partial<MarketplaceListingBody>) {
  const texts = [body.name, body.description, body.costLabel, body.illustrativeNote, ...(body.keyTerms ?? [])].filter((v): v is string => !!v)
  for (const text of texts) {
    const problem = listingCopyProblem(text)
    if (problem) throw new AppError('validation_failed', problem)
  }
}

export async function payMarketplace(deps: Deps, userId: string, body: MarketplacePayBody, meta: RequestMeta, idem: IdempotencyContext) {
  return runUserMutation(
    deps,
    userId,
    idem,
    async (snap, batch, now): Promise<MutationOutcome<{ holdingId: string; amount: number; fee: number; net: number; productName: string }>> => {
      const u = snap.user
      if (u.onboarded !== 1) throw invalidState('Finish onboarding before paying into a listing.')
      const cur = u.currency
      if (body.currency !== cur) throw new AppError('validation_failed', `Only ${cur} is enabled.`, { fields: { currency: 'Unsupported currency.' } })

      const product = await deps.db.prepare(`${PRODUCT_SELECT} WHERE p.id = ? AND p.status = 'published'`).bind(body.productId).first<MarketplaceProductRow>()
      if (!product) throw notFound('Listing')

      const amount = body.amount
      const min = Math.max(LIMITS.minMarketplace, product.min_amount)
      if (amount < min) throw new AppError('limit_exceeded', `The minimum for this listing is ${formatMoney(min, cur)}.`)
      if (amount > snap.balances.wallet) throw insufficientFunds(`You have ${formatMoney(snap.balances.wallet, cur)} in your wallet.`)

      const fee = marketplaceFee(amount, product.fee_bps, product.fee_flat)
      const net = marketplaceNet(amount, product.fee_bps, product.fee_flat)
      if (net <= 0) throw new AppError('limit_exceeded', 'That amount is too small after the fee. Try a larger amount.')

      const holdingId = newId('mkt')
      batch.add(
        `INSERT INTO marketplace_holdings (id, user_id, product_id, currency, amount, fee, net, sim_month, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        holdingId,
        userId,
        product.id,
        cur,
        amount,
        fee,
        net,
        u.sim_month,
        now,
      )

      const postings: Posting[] = [
        { account: userAccount(userId, 'wallet', cur), amount: -amount },
        { account: systemAccount('marketplace_partners', cur), amount: net },
      ]
      if (fee > 0) postings.push({ account: systemAccount('marketplace_fees', cur), amount: fee })
      const entry = postEntry(batch, {
        kind: 'marketplace_payin',
        description: `Demo pay-in to ${product.name} ${formatMoney(amount, cur)}`,
        currency: cur,
        userId,
        simMonth: u.sim_month,
        idempotencyKey: idem.key,
        now,
        postings,
      })
      new ActivityWriter(batch, userId, now, cur).add(
        u.sim_month,
        'marketplace_payin',
        `Paid into ${product.name}`,
        `${product.partner_name} · demo · test money`,
        -amount,
        entry,
      )
      audit(batch, {
        actorType: 'user',
        actorId: userId,
        action: 'marketplace.payin',
        requestId: meta.requestId,
        ipHash: meta.ipHash,
        detail: { productId: product.id, amount, fee, net },
        now,
      })
      return {
        result: { holdingId, amount, fee, net, productName: product.name },
        message: `${formatMoney(amount, cur)} of test money went to ${product.name}.`,
        status: 201,
      }
    },
  )
}

export async function createPartnerListing(
  deps: Deps,
  userId: string,
  partner: MarketplacePartnerRow,
  body: MarketplaceListingBody,
  meta: RequestMeta,
  idem: IdempotencyContext | null,
) {
  assertListingCopy(body)
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ productId: string }> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding first.')
    const productId = newId('prd')
    batch.add(
      `INSERT INTO marketplace_products (
         id, partner_id, category, name, description, min_amount, fee_bps, fee_flat, cost_label, key_terms, badge, illustrative_note, status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      productId,
      partner.id,
      body.category,
      body.name,
      body.description,
      body.minAmount,
      body.feeBps,
      body.feeFlat,
      body.costLabel,
      JSON.stringify(body.keyTerms),
      body.badge,
      body.illustrativeNote?.trim() ? body.illustrativeNote.trim() : null,
      body.status,
      now,
      now,
    )
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'marketplace.listing.create',
      target: productId,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { partnerId: partner.id, name: body.name },
      now,
    })
    return { result: { productId }, message: 'Listing saved.', status: 201 }
  })
}

export async function updatePartnerListing(
  deps: Deps,
  userId: string,
  partner: MarketplacePartnerRow,
  productId: string,
  body: MarketplaceListingPatchBody,
  meta: RequestMeta,
  idem: IdempotencyContext | null,
) {
  assertListingCopy(body)
  const existing = await deps.db.prepare(`${PRODUCT_SELECT} WHERE p.id = ? AND p.partner_id = ?`).bind(productId, partner.id).first<MarketplaceProductRow>()
  if (!existing) throw notFound('Listing')
  return runUserMutation(deps, userId, idem, (snap: UserSnapshot, batch, now): MutationOutcome<{ productId: string }> => {
    if (snap.user.onboarded !== 1) throw invalidState('Finish onboarding first.')
    const next = {
      name: body.name ?? existing.name,
      description: body.description ?? existing.description,
      category: body.category ?? existing.category,
      minAmount: body.minAmount ?? existing.min_amount,
      feeBps: body.feeBps ?? existing.fee_bps,
      feeFlat: body.feeFlat ?? existing.fee_flat,
      costLabel: body.costLabel ?? existing.cost_label,
      keyTerms: body.keyTerms ?? (JSON.parse(existing.key_terms) as string[]),
      badge: body.badge ?? existing.badge,
      illustrativeNote: body.illustrativeNote !== undefined ? (body.illustrativeNote.trim() ? body.illustrativeNote.trim() : null) : existing.illustrative_note,
      status: body.status ?? existing.status,
    }
    batch.add(
      `UPDATE marketplace_products SET category = ?, name = ?, description = ?, min_amount = ?, fee_bps = ?, fee_flat = ?, cost_label = ?, key_terms = ?,
         badge = ?, illustrative_note = ?, status = ?, updated_at = ? WHERE id = ? AND partner_id = ?`,
      next.category,
      next.name,
      next.description,
      next.minAmount,
      next.feeBps,
      next.feeFlat,
      next.costLabel,
      JSON.stringify(next.keyTerms),
      next.badge,
      next.illustrativeNote,
      next.status,
      now,
      productId,
      partner.id,
    )
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'marketplace.listing.update',
      target: productId,
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { partnerId: partner.id },
      now,
    })
    return { result: { productId }, message: 'Listing updated.' }
  })
}
