import { z } from 'zod'
import { listingCopyProblem, MARKETPLACE_BADGES, MARKETPLACE_CATEGORIES, MARKETPLACE_LISTING_STATUSES } from './marketplace'
import { CREDIT_TERMS, LIMITS } from './limits'

/**
 * Request contracts shared by the API (authoritative validation) and the app
 * (instant form feedback). Every API input is parsed with one of these.
 */

const COMMON_PASSWORDS = new Set(['password123', 'password1234', '1234567890', 'qwertyuiop', 'letmein123', 'iloveyou12', 'kalocapital', 'kalo123456'])

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long.')
  .pipe(z.email({ message: 'Enter a valid email address.' }))

export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `Use at least ${LIMITS.passwordMin} characters.`)
  .max(LIMITS.passwordMax, 'Password is too long.')
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), 'That password is too common. Try a short phrase.')
  .refine((p) => new Set(p).size >= 4, 'Use a less repetitive password.')

/** Kept in sync with CURRENCIES by a unit test. */
export const currencySchema = z.enum(['GBP', 'USD']).default('GBP')

/** Integer minor units, positive, below a sane ceiling (prevents overflow games). */
export const minorAmountSchema = z
  .number({ message: 'Amount must be a number of pence.' })
  .int('Amount must be a whole number of pence.')
  .positive('Amount must be more than 0.')
  .max(1_000_000_000, 'Amount is too large.')

export const nameSchema = z
  .string()
  .trim()
  .min(LIMITS.nameMin, 'Please enter your first name.')
  .max(LIMITS.nameMax, `Keep it under ${LIMITS.nameMax} characters.`)
  .regex(/^[\p{L}\p{M}' .-]+$/u, 'Use letters, spaces, apostrophes or hyphens only.')

export const goalSchema = z.enum(['invest', 'credit', 'save', 'learn'])
export const roleSchema = z.enum(['borrower', 'lender', 'credit_builder'])
export const rolesSchema = z.array(roleSchema).min(1, 'Choose at least one role.').max(3)
export const riskSchema = z.enum(['cautious', 'balanced', 'adventurous'])

export const signupBody = z.object({
  email: emailSchema,
  password: passwordSchema,
  acceptPrototypeTerms: z.literal(true, { message: 'Please confirm you understand this is a prototype with test money only.' }),
  acceptTerms: z.literal(true, { message: 'Please read and agree to Kalo Capital’s Terms & Conditions.' }),
})

export const loginBody = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(LIMITS.passwordMax),
})

export const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) })
export const logoutBody = z.object({ refreshToken: z.string().min(20).max(200).optional() })

export const profilePatchBody = z
  .object({ name: nameSchema.optional(), goal: goalSchema.optional(), roles: rolesSchema.optional(), risk: riskSchema.optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update.')

export const settingsPatchBody = z
  .object({ autopay: z.boolean().optional(), hideBalances: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update.')

export const identityCheckBody = z.object({
  legalName: nameSchema,
  consent: z.literal(true, { message: 'Please confirm the simulated check.' }),
})

export const onboardingCompleteBody = z.object({ name: nameSchema, roles: rolesSchema, risk: riskSchema })

export const moneyMovementBody = z.object({ amount: minorAmountSchema, currency: currencySchema })

export const investBody = z.object({
  opportunityId: z.string().min(1).max(64),
  amount: minorAmountSchema,
  currency: currencySchema,
})

export const potMixSchema = z.enum(['earned_core', 'balanced'])

/** Put money into the blindfolded Kalo Pot. Mix defaults from the person's onboarding preference. */
export const potTopUpBody = z.object({
  amount: minorAmountSchema,
  currency: currencySchema,
  mix: potMixSchema.optional(),
  risk: riskSchema.optional(),
})

export const workLinkBody = z.object({
  connector: z.enum(['adp', 'workday', 'gusto', 'sage', 'open_banking']),
  consent: z.literal(true, { message: 'Please confirm this simulated work connection.' }),
})

export const inviteCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(3, 'Enter the invite code from your employer.')
  .max(24, 'That invite code is too long.')
  .regex(/^[A-Z0-9-]+$/, 'Use letters, numbers or hyphens only.')

export const workEmailDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Enter a work email domain.')
  .max(80, 'That domain is too long.')
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'Use a domain like northgate-logistics.example.')

export const employerNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter the company name.')
  .max(80, 'Keep the company name under 80 characters.')
  .regex(/^[\p{L}\p{M}0-9'&.,() -]+$/u, 'Use letters, numbers and simple punctuation only.')

export const payCycleSchema = z.enum(['weekly', 'fortnightly', 'monthly'])

export const connectJobBody = z
  .object({
    inviteCode: inviteCodeSchema.optional(),
    workEmail: emailSchema.optional(),
    consent: z.literal(true, { message: 'Please confirm this simulated job connection.' }),
  })
  .refine((v) => Boolean(v.inviteCode || v.workEmail), { message: 'Enter an invite code or a work email.', path: ['inviteCode'] })

export const employerUpsertBody = z.object({
  id: z.string().min(1).max(80).optional(),
  name: employerNameSchema,
  inviteCode: inviteCodeSchema,
  workEmailDomain: workEmailDomainSchema,
  payCycle: payCycleSchema,
  hourlyRate: minorAmountSchema,
})

export const employerIdBody = z.object({
  employerId: z.string().min(1).max(80),
})

export const shiftCsvBody = z.object({
  employerId: z.string().min(1).max(80),
  csv: z.string().trim().min(1, 'Paste or upload a shift CSV.').max(12_000, 'That CSV is too large for this prototype.'),
})

export const earnedDrawBody = z.object({
  amount: minorAmountSchema,
  currency: currencySchema,
})

export const earnedPrefsBody = z.object({
  capPercent: z.union([z.literal(25), z.literal(50), z.literal(75)]),
  window: z.enum(['day', 'week', 'month']),
})

export const shiftCompleteBody = z.object({
  shiftId: z.string().min(1).max(80),
})

export const demoRateBody = z.object({
  hourlyRate: z.union([z.literal(1100), z.literal(1350)]),
})

/** Pay-tailored Money Coach question. Never accepts names, emails or other PII. */
export const learnCoachBody = z
  .object({
    question: z.string().trim().min(2, 'Ask a short money question.').max(500, 'Keep the question under 500 characters.'),
    hourlyRate: z.number().int().min(500).max(8000).optional(),
    weeklyHours: z.number().min(1).max(80).optional(),
    capPercent: z.union([z.literal(25), z.literal(50), z.literal(75)]).optional(),
    hasActiveDraws: z.boolean().optional(),
    hasPotBalance: z.boolean().optional(),
    feeTier: z.enum(['standard', 'regular', 'lender']).optional(),
  })
  .strict()

export const creditDrawBody = z.object({
  amount: minorAmountSchema,
  term: z.union([z.literal(CREDIT_TERMS[0]), z.literal(CREDIT_TERMS[1])], { message: 'Choose a 3 or 6 month term.' }),
})

export const marketplacePayBody = z.object({
  productId: z.string().min(1).max(64),
  amount: minorAmountSchema,
  currency: currencySchema,
})

const listingText = (min: number, max: number, empty: string) =>
  z
    .string()
    .trim()
    .min(min, empty)
    .max(max, `Keep it under ${max} characters.`)
    .refine((v) => listingCopyProblem(v) === null, { message: 'Use plain demo wording. Do not claim authorisation, promise returns, or use real brand names.' })

export const marketplaceListingBody = z.object({
  name: listingText(3, 60, 'Enter a product name.'),
  description: listingText(12, 280, 'Write a short plain-English description.'),
  category: z.enum(MARKETPLACE_CATEGORIES),
  minAmount: minorAmountSchema,
  feeBps: z.number().int().min(0).max(1_000),
  feeFlat: z.number().int().min(0).max(10_000),
  costLabel: listingText(3, 80, 'Say what it costs or the minimum.'),
  keyTerms: z
    .array(listingText(3, 120, 'Add a short term.'))
    .min(1, 'Add at least one key term.')
    .max(6),
  badge: z.enum(MARKETPLACE_BADGES),
  illustrativeNote: z
    .string()
    .trim()
    .max(180)
    .refine((v) => v.length === 0 || listingCopyProblem(v) === null, {
      message: 'Use plain demo wording. Do not claim authorisation, promise returns, or use real brand names.',
    })
    .optional(),
  status: z.enum(MARKETPLACE_LISTING_STATUSES),
})

export const marketplaceListingPatchBody = marketplaceListingBody.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update.')

export const partnerUnlockBody = z.object({
  code: z.string().trim().min(4, 'Enter the demo partner code.').max(40),
})

export const emptyBody = z.object({}).strict()

export const resetBody = z.object({ confirm: z.literal('RESET', { message: 'Type RESET to confirm.' }) })
export const deleteAccountBody = z.object({
  password: z.string().min(1, 'Enter your password.').max(LIMITS.passwordMax),
  confirm: z.literal('DELETE', { message: 'Type DELETE to confirm.' }),
})

export type SignupBody = z.infer<typeof signupBody>
export type LoginBody = z.infer<typeof loginBody>
export type ProfilePatchBody = z.infer<typeof profilePatchBody>
export type SettingsPatchBody = z.infer<typeof settingsPatchBody>
export type IdentityCheckBody = z.infer<typeof identityCheckBody>
export type OnboardingCompleteBody = z.infer<typeof onboardingCompleteBody>
export type MoneyMovementBody = z.infer<typeof moneyMovementBody>
export type InvestBody = z.infer<typeof investBody>
export type PotTopUpBody = z.infer<typeof potTopUpBody>
export type CreditDrawBody = z.infer<typeof creditDrawBody>
export type WorkLinkBody = z.infer<typeof workLinkBody>
export type ConnectJobBody = z.infer<typeof connectJobBody>
export type EmployerUpsertBody = z.infer<typeof employerUpsertBody>
export type EmployerIdBody = z.infer<typeof employerIdBody>
export type ShiftCsvBody = z.infer<typeof shiftCsvBody>
export type EarnedDrawBody = z.infer<typeof earnedDrawBody>
export type EarnedPrefsBody = z.infer<typeof earnedPrefsBody>
export type ShiftCompleteBody = z.infer<typeof shiftCompleteBody>
export type DemoRateBody = z.infer<typeof demoRateBody>
export type LearnCoachBody = z.infer<typeof learnCoachBody>
export type MarketplacePayBody = z.infer<typeof marketplacePayBody>
export type MarketplaceListingBody = z.infer<typeof marketplaceListingBody>
export type MarketplaceListingPatchBody = z.infer<typeof marketplaceListingPatchBody>
export type PartnerUnlockBody = z.infer<typeof partnerUnlockBody>
