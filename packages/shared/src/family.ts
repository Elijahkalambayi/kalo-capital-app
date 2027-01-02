import { z } from 'zod'
import type { Currency, MinorUnits } from './money'

/**
 * Family Pot (prototype, test money only).
 * An earner shares a small % of each finished shift with adult family members,
 * who can spend it on their simulated Kalo card within a weekly limit.
 */

export const FAMILY_SHARE_MIN_PERCENT = 1
export const FAMILY_SHARE_MAX_PERCENT = 50
export const FAMILY_WEEKLY_LIMIT_MAX: MinorUnits = 500_00
export const FAMILY_WEEK_MS = 7 * 24 * 60 * 60 * 1000

export type FamilyRole = 'earner' | 'member'
export type FamilyMemberStatus = 'active' | 'frozen' | 'removed'

/** Share of one shift's base pay that goes to the family pot, rounded down to the penny. */
export function familyShareAmount(shiftPay: MinorUnits, sharePercent: number): MinorUnits {
  if (!Number.isFinite(shiftPay) || shiftPay <= 0) return 0
  return Math.floor((shiftPay * sharePercent) / 100)
}

/** What a member can spend right now: never more than the pot holds, never more than their weekly limit allows. */
export function familyAvailableToMember(input: { potBalance: MinorUnits; weeklyLimit: MinorUnits; spentThisWeek: MinorUnits; frozen: boolean }): MinorUnits {
  if (input.frozen) return 0
  return Math.max(0, Math.min(input.potBalance, input.weeklyLimit - input.spentThisWeek))
}

const familyName = z.string().trim().min(1, 'Give your Family Pot a name.').max(40, 'Keep the name under 40 characters.')

export const familyCreateBody = z.object({ name: familyName }).strict()

export const familyInviteBody = z
  .object({
    contact: z.string().trim().min(3, 'Enter an email or phone number.').max(120, 'That email or phone number is too long.'),
    role: z.enum(['earner', 'member']).default('member'),
  })
  .strict()
  .superRefine((v, ctx) => {
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.contact)
    const phone = /^\+?[\d\s()-]{7,20}$/.test(v.contact)
    if (!email && !phone) ctx.addIssue({ code: 'custom', path: ['contact'], message: 'Enter a valid email or phone number.' })
  })

export const familyAcceptBody = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{4,16}$/, 'Enter the invite code you were sent.'),
  })
  .strict()

export const familyShareBody = z
  .object({
    sharePercent: z
      .number({ message: 'Choose a share from 1% to 50%.' })
      .int('Choose a whole percentage.')
      .min(FAMILY_SHARE_MIN_PERCENT, 'The smallest share is 1%.')
      .max(FAMILY_SHARE_MAX_PERCENT, 'The biggest share is 50%.'),
    paused: z.boolean(),
  })
  .strict()

export const familyLimitBody = z
  .object({
    weeklyLimit: z
      .number({ message: 'Enter a weekly limit in pence.' })
      .int('The weekly limit must be a whole number of pence.')
      .min(0, 'The weekly limit cannot be below £0.')
      .max(FAMILY_WEEKLY_LIMIT_MAX, 'The weekly limit can be up to £500.'),
  })
  .strict()

export const familyFreezeBody = z.object({ frozen: z.boolean() }).strict()

export const familySpendBody = z
  .object({
    amount: z
      .number({ message: 'Enter an amount in pence.' })
      .int('Amount must be a whole number of pence.')
      .positive('Amount must be more than £0.')
      .max(FAMILY_WEEKLY_LIMIT_MAX, 'Amount is too large.'),
    merchant: z.string().trim().min(1).max(40).default('Card payment'),
  })
  .strict()

export type FamilyCreateBody = z.infer<typeof familyCreateBody>
export type FamilyInviteBody = z.infer<typeof familyInviteBody>
export type FamilyAcceptBody = z.infer<typeof familyAcceptBody>
export type FamilyShareBody = z.infer<typeof familyShareBody>
export type FamilyLimitBody = z.infer<typeof familyLimitBody>
export type FamilyFreezeBody = z.infer<typeof familyFreezeBody>
export type FamilySpendBody = z.infer<typeof familySpendBody>

export interface FamilyNoticeDTO {
  id: string
  message: string
  amount: MinorUnits
  createdAt: number
}

export interface FamilyEventDTO {
  id: string
  kind: string
  title: string
  detail: string | null
  amount: MinorUnits | null
  memberName: string | null
  createdAt: number
}

/** Earner view of one family member. Never sent to members. */
export interface FamilyMemberDTO {
  id: string
  name: string
  role: FamilyRole
  status: FamilyMemberStatus
  isYou: boolean
  weeklyLimit: MinorUnits
  spentThisWeek: MinorUnits
  available: MinorUnits
  sharePercent: number | null
  sharePaused: boolean | null
}

export interface FamilyInviteDTO {
  id: string
  contact: string
  contactKind: 'email' | 'phone'
  role: FamilyRole
  code: string
  status: 'pending' | 'accepted' | 'cancelled'
  createdAt: number
}

export interface FamilyPendingInviteDTO {
  code: string
  potName: string
  invitedBy: string
  role: FamilyRole
}

interface FamilyBaseDTO {
  currency: Currency
  /** Unseen "ready to use" notices for this person. */
  notices: FamilyNoticeDTO[]
  /** Invites addressed to this person's email that are still waiting. */
  pendingInvites: FamilyPendingInviteDTO[]
}

export interface FamilyNoneDTO extends FamilyBaseDTO {
  status: 'none'
}

export interface FamilyEarnerDTO extends FamilyBaseDTO {
  status: 'earner'
  pot: { id: string; name: string; balance: MinorUnits; contributedByYou: MinorUnits }
  you: { memberId: string; sharePercent: number; sharePaused: boolean; workLinked: boolean }
  members: FamilyMemberDTO[]
  invites: FamilyInviteDTO[]
  activity: FamilyEventDTO[]
  nextShift: { id: string; label: string; estimatedPay: MinorUnits } | null
}

export interface FamilyMemberViewDTO extends FamilyBaseDTO {
  status: 'member'
  potName: string
  memberName: string
  frozen: boolean
  /** Only what this member can use. The pot total and other members are never included. */
  availableToYou: MinorUnits
  yourWeeklyLimit: MinorUnits
  spentThisWeek: MinorUnits
  cardSpends: { id: string; merchant: string; amount: MinorUnits; createdAt: number }[]
}

export type FamilyDTO = FamilyNoneDTO | FamilyEarnerDTO | FamilyMemberViewDTO
