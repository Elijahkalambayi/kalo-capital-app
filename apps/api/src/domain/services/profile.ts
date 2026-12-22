import type { IdentityCheckBody, OnboardingCompleteBody, ProfilePatchBody, SettingsPatchBody } from '@kalo/shared'
import { LIMITS, formatMoney, legacyGoalFromRoles, parseRoles, trustScore } from '@kalo/shared'
import { invalidState } from '../../http/errors'
import { newId } from '../../infra/ids'
import type { Deps } from '../deps'
import { postEntry, systemAccount, transfer, userAccount } from '../ledger/ledger'
import { enqueue } from '../outbox/outbox'
import { ActivityWriter, audit } from './journal'
import type { IdempotencyContext, MutationOutcome, RequestMeta } from './mutation'
import { runUserMutation } from './mutation'
import { callProvider, liveProviders } from './providers'
import { trustInputOf } from './snapshot'

export async function updateProfile(deps: Deps, userId: string, body: ProfilePatchBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ updated: string[] }> => {
    const u = snap.user
    if ((body.goal !== undefined || body.roles !== undefined) && u.onboarded !== 1) throw invalidState('Finish onboarding first.')
    const roles = body.roles ?? parseRoles(u.roles, u.goal)
    const goal = body.roles ? legacyGoalFromRoles(body.roles) : (body.goal ?? u.goal)
    batch.add(
      'UPDATE users SET name = ?, goal = ?, roles = ?, risk = ? WHERE id = ?',
      body.name ?? u.name,
      goal,
      JSON.stringify(roles),
      body.risk ?? u.risk,
      userId,
    )
    const updated = Object.keys(body)
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'profile.update',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { fields: updated },
      now,
    })
    return { result: { updated }, message: 'Profile saved.' }
  })
}

export async function updateSettings(deps: Deps, userId: string, body: SettingsPatchBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ updated: string[] }> => {
    const u = snap.user
    const autopay = body.autopay ?? u.autopay === 1
    const hide = body.hideBalances ?? u.hide_balances === 1
    batch.add('UPDATE users SET autopay = ?, hide_balances = ? WHERE id = ?', autopay ? 1 : 0, hide ? 1 : 0, userId)
    audit(batch, { actorType: 'user', actorId: userId, action: 'settings.update', requestId: meta.requestId, ipHash: meta.ipHash, detail: body, now })
    const message = body.autopay === undefined ? 'Settings saved.' : autopay ? 'Autopay is on.' : 'Autopay is off.'
    return { result: { updated: Object.keys(body) }, message }
  })
}

/**
 * Simulated identity verification through the KycProvider port (identity +
 * AML screening). No documents or real personal data are collected.
 */
export async function identityCheck(deps: Deps, userId: string, body: IdentityCheckBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  const providers = liveProviders(deps)
  const providerKey = `kyc:${userId}:${idem?.key ?? newId('kyc')}`
  // Provider calls happen before the transaction and are idempotent by key, so a retry gets the same answer.
  const identity = await callProvider(() => providers.kyc.verifyIdentity({ userId, legalName: body.legalName, idempotencyKey: providerKey }))
  const aml = await callProvider(() => providers.kyc.screenAml({ userId, name: body.legalName, idempotencyKey: `${providerKey}:aml` }))
  const status = identity.status === 'passed' && aml.status === 'hit' ? 'review' : identity.status
  const reasons = aml.status === 'hit' ? [...identity.reasons, 'Simulated screening match needs a manual review.'] : identity.reasons

  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ status: string; reasons: string[] }> => {
    if (snap.user.identity_status === 'passed') throw invalidState('Your identity is already verified.')
    batch.add('UPDATE users SET identity_status = ? WHERE id = ?', status, userId)
    batch.add(
      'INSERT INTO kyc_checks (id, user_id, provider, kind, status, external_ref, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      newId('kyc'),
      userId,
      providers.name,
      'identity',
      identity.status,
      identity.reference,
      JSON.stringify(identity.reasons),
      now,
    )
    batch.add(
      'INSERT INTO kyc_checks (id, user_id, provider, kind, status, external_ref, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      newId('kyc'),
      userId,
      providers.name,
      'aml_screening',
      aml.status,
      aml.reference,
      null,
      now,
    )
    const activity = new ActivityWriter(batch, userId, now, snap.user.currency)
    const title = status === 'passed' ? 'Identity verified (simulated)' : status === 'review' ? 'Identity check needs review' : 'Identity check not passed'
    activity.add(snap.user.sim_month, 'identity', title, reasons.join(' ') || null)
    audit(batch, {
      actorType: 'user',
      actorId: userId,
      action: 'kyc.check',
      requestId: meta.requestId,
      ipHash: meta.ipHash,
      detail: { status, aml: aml.status },
      now,
    })
    const message =
      status === 'passed'
        ? 'Simulated identity check passed.'
        : status === 'review'
          ? 'Your simulated check needs a manual review. You can try again with your legal name.'
          : 'The simulated check did not pass. Check the name and try again.'
    return { result: { status, reasons }, message }
  })
}

/** Saves the profile, grants the one-time £100 welcome test money and opens the provider account. */
export async function completeOnboarding(deps: Deps, userId: string, body: OnboardingCompleteBody, meta: RequestMeta, idem: IdempotencyContext | null) {
  const providers = liveProviders(deps)
  return runUserMutation(deps, userId, idem, (snap, batch, now): MutationOutcome<{ welcomeGranted: number }> => {
    const u = snap.user
    if (u.identity_status !== 'passed') throw invalidState('Complete the simulated identity check first.')
    if (u.onboarded === 1) throw invalidState('Onboarding is already complete.')
    const cur = u.currency
    batch.add(
      'UPDATE users SET name = ?, goal = ?, roles = ?, risk = ?, onboarded = 1, welcome_granted = 1 WHERE id = ?',
      body.name,
      legacyGoalFromRoles(body.roles),
      JSON.stringify(body.roles),
      body.risk,
      userId,
    )
    const activity = new ActivityWriter(batch, userId, now, cur)
    let granted = 0
    if (u.welcome_granted !== 1) {
      granted = LIMITS.welcomeGrant
      const entry = postEntry(batch, {
        kind: 'welcome_grant',
        description: 'Welcome test money',
        currency: cur,
        userId,
        simMonth: u.sim_month,
        now,
        postings: transfer(systemAccount('promotions', cur), userAccount(userId, 'wallet', cur), granted),
      })
      activity.add(u.sim_month, 'welcome', 'Welcome to Kalō', `${formatMoney(granted, cur)} test money added to your wallet`, granted, entry)
    }
    enqueue(batch, {
      topic: 'accounts.open',
      payload: { userId, name: body.name, provider: providers.name },
      idempotencyKey: `accounts.open:${userId}:${cur}`,
      now,
    })
    enqueue(batch, {
      topic: 'notifications.send',
      payload: { userId, template: 'welcome', title: 'Welcome to Kalō Capital', body: 'Your test wallet is ready.', provider: providers.name },
      idempotencyKey: `notify:${userId}:welcome`,
      now,
    })
    // First Trust Score point so the history chart starts at onboarding.
    const score = trustScore(trustInputOf(snap, { identityVerified: true }))
    batch.add('INSERT OR REPLACE INTO score_history (user_id, month, score) VALUES (?, ?, ?)', userId, u.sim_month, score)
    audit(batch, { actorType: 'user', actorId: userId, action: 'onboarding.complete', requestId: meta.requestId, ipHash: meta.ipHash, now })
    return {
      result: { welcomeGranted: granted },
      message: granted ? `You're all set. ${formatMoney(granted, cur)} test money is in your wallet.` : "You're all set.",
    }
  })
}
