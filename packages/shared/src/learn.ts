import {
  DEMO_HOURLY_RATE,
  FEE_TIER_RULES,
  LIVING_WAGE_ANNUAL,
  earnedFeeForTier,
  earnedWages,
  feeTierFromActivity,
  type CapPercent,
  type FeeTier,
} from './earned'
import { formatMoney, type MinorUnits } from './money'

/** Mid-earner band starts above the living-wage line and runs to this annual figure. */
export const MID_EARNER_ANNUAL: MinorUnits = 45_000_00

export const PAY_BRACKETS = ['starter', 'mid', 'higher'] as const
export type PayBracket = (typeof PAY_BRACKETS)[number]

export const PAY_BRACKET_LABEL: Record<PayBracket, string> = {
  starter: 'Starter · living-wage',
  mid: 'Mid-earner',
  higher: 'Higher-earner',
}

export const LEARN_DISCLAIMER =
  'Educational information only — not regulated financial advice. Kalo Capital is not authorised by the FCA, SEC or FINRA. This prototype uses simulated test money. Capital at risk. Returns are illustrative only and never guaranteed.'

export const LEARN_COACH_TAG = 'Educational guide — not financial advice'

/** Illustrative cost of a typical high-cost payday loan: about £24 per £100 for a short borrow. */
export const TYPICAL_PAYDAY_LOAN_BPS = 2400

export const DEFAULT_WEEKLY_HOURS = 40
export const MIN_WEEKLY_HOURS = 1
export const MAX_WEEKLY_HOURS = 80
export const MIN_HOURLY_RATE: MinorUnits = 5_00
export const MAX_HOURLY_RATE: MinorUnits = 80_00

export interface LearnProfileInput {
  hourlyRate: MinorUnits
  weeklyHours: number
}

export interface WeeklyBudget {
  rent: MinorUnits
  bills: MinorUnits
  food: MinorUnits
  travel: MinorUnits
  buffer: MinorUnits
  fun: MinorUnits
}

export interface LearnProfile {
  hourlyRate: MinorUnits
  weeklyHours: number
  weeklyPay: MinorUnits
  annualizedPay: MinorUnits
  bracket: PayBracket
  bracketLabel: string
  mandatoryCapPercent: CapPercent
  recommendFifty: boolean
  typicalShiftHours: number
  typicalShiftPay: MinorUnits
  bufferTarget: MinorUnits
  weeklyBudget: WeeklyBudget
  tips: string[]
}

export interface PaydaySplitInput {
  shiftEarnings: MinorUnits
  withdrawPercent: number
  hourlyRate: MinorUnits
  weeklyHours?: number
  feeTier?: FeeTier
}

export interface PaydaySplitResult {
  shiftEarnings: MinorUnits
  capPercent: CapPercent
  requestedPercent: number
  withdrawPercent: number
  clamped: boolean
  cashNow: MinorUnits
  fee: MinorUnits
  paydayDeduction: MinorUnits
  paydayRemaining: MinorUnits
  paydayLoanCost: MinorUnits
  savedVsPaydayLoan: MinorUnits
  feeTier: FeeTier
}

export interface LearnChoice {
  id: string
  label: string
  correct: boolean
  explanation: string
}

export interface LearnScenario {
  id: string
  title: string
  prompt: string
  choices: LearnChoice[]
}

export interface CoachContext {
  hourlyRate: MinorUnits
  weeklyHours: number
  annualizedPay: MinorUnits
  bracket: PayBracket
  capPercent: CapPercent
  hasActiveDraws: boolean
  hasPotBalance: boolean
  feeTier: FeeTier
}

export interface CoachReply {
  answer: string
  topic: string
  disclaimer: string
}

export function clampHourlyRate(hourlyRate: number): MinorUnits {
  if (!Number.isFinite(hourlyRate)) return DEMO_HOURLY_RATE
  return Math.min(MAX_HOURLY_RATE, Math.max(MIN_HOURLY_RATE, Math.round(hourlyRate)))
}

export function clampWeeklyHours(hours: number): number {
  if (!Number.isFinite(hours)) return DEFAULT_WEEKLY_HOURS
  return Math.min(MAX_WEEKLY_HOURS, Math.max(MIN_WEEKLY_HOURS, Math.round(hours * 2) / 2))
}

export function annualizedFromHours(hourlyRate: MinorUnits, weeklyHours: number): MinorUnits {
  return Math.round(hourlyRate * clampWeeklyHours(weeklyHours) * 52)
}

export function payBracket(annualizedPay: MinorUnits): PayBracket {
  if (annualizedPay <= LIVING_WAGE_ANNUAL) return 'starter'
  if (annualizedPay <= MID_EARNER_ANNUAL) return 'mid'
  return 'higher'
}

export function typicalShiftHoursFor(weeklyHours: number): number {
  const hours = clampWeeklyHours(weeklyHours)
  if (hours <= 16) return 4
  if (hours <= 28) return 6
  return 8
}

export function bufferTargetFor(bracket: PayBracket): MinorUnits {
  if (bracket === 'starter') return 250_00
  if (bracket === 'mid') return 400_00
  return 750_00
}

function splitBudget(weeklyPay: MinorUnits, bracket: PayBracket): WeeklyBudget {
  const rentShare = bracket === 'starter' ? 40 : bracket === 'mid' ? 35 : 30
  const billsShare = 15
  const foodShare = bracket === 'higher' ? 12 : 15
  const travelShare = 8
  const bufferShare = bracket === 'starter' ? 8 : 10
  const rent = Math.floor((weeklyPay * rentShare) / 100)
  const bills = Math.floor((weeklyPay * billsShare) / 100)
  const food = Math.floor((weeklyPay * foodShare) / 100)
  const travel = Math.floor((weeklyPay * travelShare) / 100)
  const buffer = Math.floor((weeklyPay * bufferShare) / 100)
  const fun = Math.max(0, weeklyPay - rent - bills - food - travel - buffer)
  return { rent, bills, food, travel, buffer, fun }
}

function tipsFor(profile: Omit<LearnProfile, 'tips'>): string[] {
  const cap = profile.mandatoryCapPercent
  const tips = [
    `On ${formatMoney(profile.hourlyRate)} an hour and ${profile.weeklyHours} hours a week, a typical shift is about ${formatMoney(profile.typicalShiftPay)}.`,
    `Your Anytime Pay hard cap is ${cap}%. That is the most you can take before payday.`,
  ]
  if (profile.recommendFifty) {
    tips.push('You can go up to 75%, but keeping at least 50% for payday is the safer default.')
  } else {
    tips.push('On the living-wage tier the 50% cap is mandatory, so half of punched pay stays for payday.')
  }
  tips.push(`A first buffer target on this pay is ${formatMoney(profile.bufferTarget)}. Small amounts still count.`)
  if (profile.bracket === 'starter') {
    tips.push('Put rent and bills first. A surprise cost is easier when half of each shift is still waiting on payday.')
  } else if (profile.bracket === 'mid') {
    tips.push('A weekly split of rent, bills, food and a buffer keeps Anytime Pay as a top-up, not the whole plan.')
  } else {
    tips.push('Higher pay still benefits from a payday half. Use extra room for a bigger buffer, not bigger draws.')
  }
  return tips
}

export function buildLearnProfile(input: LearnProfileInput): LearnProfile {
  const hourlyRate = clampHourlyRate(input.hourlyRate)
  const weeklyHours = clampWeeklyHours(input.weeklyHours)
  const weeklyPay = Math.round(hourlyRate * weeklyHours)
  const annualizedPay = annualizedFromHours(hourlyRate, weeklyHours)
  const bracket = payBracket(annualizedPay)
  const typicalShiftHours = typicalShiftHoursFor(weeklyHours)
  const typicalShiftPay = earnedWages(typicalShiftHours * 100, hourlyRate)
  const draft = {
    hourlyRate,
    weeklyHours,
    weeklyPay,
    annualizedPay,
    bracket,
    bracketLabel: PAY_BRACKET_LABEL[bracket],
    mandatoryCapPercent: (annualizedPay <= LIVING_WAGE_ANNUAL ? 50 : 75) as CapPercent,
    recommendFifty: annualizedPay > LIVING_WAGE_ANNUAL,
    typicalShiftHours,
    typicalShiftPay,
    bufferTarget: bufferTargetFor(bracket),
    weeklyBudget: splitBudget(weeklyPay, bracket),
  }
  return { ...draft, tips: tipsFor(draft) }
}

export function typicalPaydayLoanCost(amount: MinorUnits): MinorUnits {
  if (amount <= 0) return 0
  return Math.max(1, Math.floor((amount * TYPICAL_PAYDAY_LOAN_BPS) / 10_000))
}

export function simulatePaydaySplit(input: PaydaySplitInput): PaydaySplitResult {
  const weeklyHours = clampWeeklyHours(input.weeklyHours ?? DEFAULT_WEEKLY_HOURS)
  const profile = buildLearnProfile({ hourlyRate: input.hourlyRate, weeklyHours })
  const capPercent = profile.mandatoryCapPercent
  const requested = Math.round(input.withdrawPercent)
  const withdrawPercent = Math.min(capPercent, Math.max(0, requested))
  const shiftEarnings = Math.max(0, Math.round(input.shiftEarnings))
  const cashNow = Math.floor((shiftEarnings * withdrawPercent) / 100)
  const feeTier = input.feeTier ?? 'standard'
  const fee = earnedFeeForTier(cashNow, feeTier)
  const paydayDeduction = cashNow + fee
  return {
    shiftEarnings,
    capPercent,
    requestedPercent: requested,
    withdrawPercent,
    clamped: requested > capPercent,
    cashNow,
    fee,
    paydayDeduction,
    paydayRemaining: Math.max(0, shiftEarnings - paydayDeduction),
    paydayLoanCost: typicalPaydayLoanCost(cashNow),
    savedVsPaydayLoan: Math.max(0, typicalPaydayLoanCost(cashNow) - fee),
    feeTier,
  }
}

export function learnScenarios(profile: LearnProfile): LearnScenario[] {
  const bill = Math.max(15_00, Math.round(profile.hourlyRate * 3))
  const halfShift = Math.floor(profile.typicalShiftPay / 2)
  const maxDraw = Math.floor((profile.typicalShiftPay * profile.mandatoryCapPercent) / 100)
  const potPutIn = profile.bracket === 'starter' ? 1_00 : profile.bracket === 'mid' ? 5_00 : 10_00
  const rentKeep = Math.floor(profile.weeklyPay / 2)
  return [
    {
      id: 'surprise-bill',
      title: 'A surprise bill lands',
      prompt: `A ${formatMoney(bill)} bill shows up mid-week. You have just finished a ${profile.typicalShiftHours}-hour shift worth ${formatMoney(profile.typicalShiftPay)} at ${formatMoney(profile.hourlyRate)} an hour. What is the steadiest move?`,
      choices: [
        {
          id: 'half',
          label: `Take up to ${formatMoney(halfShift)} (half the shift) if you need it, and leave the rest for payday`,
          correct: true,
          explanation: `Half of this shift is ${formatMoney(halfShift)}. That can cover a ${formatMoney(bill)} bill without emptying payday. Your hard cap is ${profile.mandatoryCapPercent}%.`,
        },
        {
          id: 'max',
          label: `Take the maximum ${formatMoney(maxDraw)} right now`,
          correct: false,
          explanation: `You can take up to ${profile.mandatoryCapPercent}%, but maxing a shift leaves less for rent week. Cover the ${formatMoney(bill)} bill, then stop.`,
        },
        {
          id: 'loan',
          label: `Skip Anytime Pay and use a typical high-cost payday loan for ${formatMoney(bill)}`,
          correct: false,
          explanation: `A typical high-cost payday loan on ${formatMoney(bill)} could cost about ${formatMoney(typicalPaydayLoanCost(bill))} in fees. Anytime Pay on the same amount is a small capped fee, and this is still educational info only.`,
        },
      ],
    },
    {
      id: 'rent-week',
      title: 'Keep 50% for rent week',
      prompt: `This week's pay is about ${formatMoney(profile.weeklyPay)}. Rent week is coming. How much should still be waiting on payday?`,
      choices: [
        {
          id: 'keep-half',
          label: `Keep at least ${formatMoney(rentKeep)} (half) for payday`,
          correct: true,
          explanation: `Half of ${formatMoney(profile.weeklyPay)} is ${formatMoney(rentKeep)}. ${
            profile.recommendFifty
              ? 'Your hard cap is 75%, but 50% is the recommended ceiling so rent week is covered.'
              : 'On your living-wage tier the 50% cap is mandatory, so this is also the hard limit.'
          }`,
        },
        {
          id: 'keep-quarter',
          label: `Keep only 25% and take the rest now`,
          correct: false,
          explanation: `Keeping only a quarter of ${formatMoney(profile.weeklyPay)} leaves about ${formatMoney(Math.floor(profile.weeklyPay / 4))} for payday. That is tight for rent week.`,
        },
        {
          id: 'take-all',
          label: 'Take everything you have earned so far',
          correct: false,
          explanation: 'Anytime Pay never unlocks 100%. Caps exist so payday still lands with money for rent and bills.',
        },
      ],
    },
    {
      id: 'first-buffer',
      title: `Build a first ${formatMoney(profile.bufferTarget)} buffer`,
      prompt: `You want a first cash buffer of ${formatMoney(profile.bufferTarget)} on ${formatMoney(profile.weeklyPay)} a week. What pace fits this pay?`,
      choices: [
        {
          id: 'weekly-slice',
          label: `Move ${formatMoney(profile.weeklyBudget.buffer)} a week from the buffer slice of your budget`,
          correct: true,
          explanation: `On this pay, a weekly buffer slice of ${formatMoney(profile.weeklyBudget.buffer)} gets you toward ${formatMoney(profile.bufferTarget)} without raiding rent money.`,
        },
        {
          id: 'skip-rent',
          label: 'Skip rent this week and dump it all into savings',
          correct: false,
          explanation: 'A buffer helps, but rent still comes first. Build the buffer from the leftover slice, not from housing money.',
        },
        {
          id: 'wait-raise',
          label: 'Wait until you earn more before saving anything',
          correct: false,
          explanation: `A first buffer of ${formatMoney(profile.bufferTarget)} is built from small weekly amounts on the pay you have now.`,
        },
      ],
    },
    {
      id: 'pot-pound',
      title: `Put ${formatMoney(potPutIn)} into the Kalo Pot`,
      prompt: `You are thinking of putting ${formatMoney(potPutIn)} of test money into the Kalo Pot. What should you remember?`,
      choices: [
        {
          id: 'risk',
          label: 'Start small, only with money I can leave, and remember capital is at risk',
          correct: true,
          explanation: `Putting in ${formatMoney(potPutIn)} is allowed from £1. Lender returns are illustrative only, never guaranteed, and capital is at risk. This prototype uses test money.`,
        },
        {
          id: 'guaranteed',
          label: 'The pot pays a guaranteed return, so I should put in as much as I can',
          correct: false,
          explanation: 'Returns are never guaranteed. Capital at risk. Only put in money you can leave, and never treat a target rate as a promise.',
        },
        {
          id: 'pot-size',
          label: 'I should wait until I know the total size of the Kalo Pot',
          correct: false,
          explanation: 'The total pot size is internal to Kalo Capital. You can still start from £1 of test money. Capital at risk.',
        },
      ],
    },
  ]
}

export function coachContextFromProfile(
  profile: LearnProfile,
  extras: { hasActiveDraws?: boolean; hasPotBalance?: boolean; regularOnTime?: boolean } = {},
): CoachContext {
  const hasPotBalance = !!extras.hasPotBalance
  return {
    hourlyRate: profile.hourlyRate,
    weeklyHours: profile.weeklyHours,
    annualizedPay: profile.annualizedPay,
    bracket: profile.bracket,
    capPercent: profile.mandatoryCapPercent,
    hasActiveDraws: !!extras.hasActiveDraws,
    hasPotBalance,
    feeTier: feeTierFromActivity({ hasPotBalance, regularOnTime: extras.regularOnTime }),
  }
}

function gbp(amount: MinorUnits): string {
  return formatMoney(amount)
}

function withDisclaimer(answer: string): string {
  if (answer.includes('Educational information only')) return answer
  return `${answer.trim()}\n\n${LEARN_DISCLAIMER}`
}

export function coachAnswerLooksCompliant(text: string): boolean {
  const t = text.toLowerCase()
  const claimsAuth = /\b(fca|sec|finra)\b.{0,40}\b(authoris|authoriz|regulat)/.test(t) || /\b(authoris|authoriz|regulat).{0,40}\b(fca|sec|finra)\b/.test(t)
  const negatedAuth = /\b(not|never|no)\b.{0,24}\b(authoris|authoriz|regulat)/.test(t)
  if (claimsAuth && !negatedAuth) return false
  if (/\bguaranteed returns?\b/.test(t) && !/\b(never|not|no)\b.{0,24}\bguaranteed returns?\b/.test(t)) return false
  if (/\bthis is (regulated )?financial advice\b/.test(t)) return false
  if (/\btotal (kalo )?pot (size|is|of)\b/.test(t)) return false
  return true
}

export function sanitizeCoachAnswer(text: string, fallback: string): string {
  const trimmed = text.trim()
  if (!trimmed || !coachAnswerLooksCompliant(trimmed)) return withDisclaimer(fallback)
  return withDisclaimer(trimmed)
}

export const LEARN_COACH_SYSTEM_PROMPT = `You are the Kalo AI Money Coach inside a prototype money app called Kalō CAPITAL.
Speak in plain, catchy, everyday English. No stiff fintech jargon.
You give educational information only — never regulated financial advice.
Never claim FCA, SEC or FINRA authorisation or regulation.
Never promise or imply guaranteed lender returns. Always say capital is at risk when the Kalo Pot comes up. Returns are illustrative only.
Never reveal the total size of the Kalo Pot. That figure is internal.
The live app is a prototype using simulated test money. No real wages or credit move.
Anytime Pay fee tiers: standard 2% (max £2), regular on-time users 1.5% (max £1.50), active Kalo Pot lenders 1% (max £1). Fees are capped percentages, not compounding interest.
Responsible caps: mandatory 50% for living-wage / starter pay at or below £25,000 a year; mandatory 75% above that, with a nudge to keep at least 50% for payday.
Use the person's own pay numbers from the context. Keep answers short (under 140 words).
End with: Educational information only — not regulated financial advice.`

function topicFor(question: string): string {
  const q = question.toLowerCase()
  if (/(safe|how much|cap|take|draw|withdraw|shift)/.test(q)) return 'safe-draw'
  if (/(budget|week|rent|bills)/.test(q)) return 'budget'
  if (/(1%|1 %|fee|unlock|regular)/.test(q)) return 'fees'
  if (/(buffer|save|saving|emergency)/.test(q)) return 'buffer'
  if (/(pot|put in|lend|invest)/.test(q)) return 'pot'
  if (/(payday loan|high.cost|borrow)/.test(q)) return 'payday-loan'
  return 'general'
}

export function deterministicCoach(question: string, ctx: CoachContext): CoachReply {
  const profile = buildLearnProfile({ hourlyRate: ctx.hourlyRate, weeklyHours: ctx.weeklyHours })
  const split = simulatePaydaySplit({
    shiftEarnings: profile.typicalShiftPay,
    withdrawPercent: 50,
    hourlyRate: profile.hourlyRate,
    weeklyHours: profile.weeklyHours,
    feeTier: ctx.feeTier,
  })
  const feeRule = FEE_TIER_RULES[ctx.feeTier]
  const topic = topicFor(question)
  let answer: string
  if (topic === 'safe-draw') {
    answer = `On ${gbp(profile.hourlyRate)} an hour, an ${profile.typicalShiftHours}-hour shift is about ${gbp(profile.typicalShiftPay)}. Your hard cap is ${profile.mandatoryCapPercent}%, so the most Anytime Pay would unlock from that shift is ${gbp(Math.floor((profile.typicalShiftPay * profile.mandatoryCapPercent) / 100))}. A safer everyday take is half: ${gbp(split.cashNow)} now, with a ${gbp(split.fee)} fee on the ${feeRule.percentLabel} tier, and ${gbp(split.paydayRemaining)} still landing on payday.${
      profile.recommendFifty ? ' You can go to 75%, but keeping 50% for payday is the nudge.' : ' On the living-wage tier, 50% is mandatory.'
    }${ctx.hasActiveDraws ? ' You already have an open draw, so check what is left under the cap before taking more.' : ''}`
  } else if (topic === 'budget') {
    const b = profile.weeklyBudget
    answer = `A simple weekly split on ${gbp(profile.weeklyPay)} (${profile.weeklyHours} hours at ${gbp(profile.hourlyRate)}) could look like: rent ${gbp(b.rent)}, bills ${gbp(b.bills)}, food ${gbp(b.food)}, travel ${gbp(b.travel)}, buffer ${gbp(b.buffer)}, and ${gbp(b.fun)} left over. Treat Anytime Pay as a top-up inside this plan, not as extra income.`
  } else if (topic === 'fees') {
    answer = `Standard Anytime Pay is 2% of the draw, never more than £2. Regular on-time users can unlock 1.5% (max £1.50). Active Kalo Pot lenders can unlock 1% (max £1). Right now your guide tier is ${feeRule.title}: ${feeRule.percentLabel}, capped at ${feeRule.capLabel}. Putting test money into the pot is optional, starts from £1, and capital is at risk.`
  } else if (topic === 'buffer') {
    answer = `A first buffer on your pay is ${gbp(profile.bufferTarget)}. Moving ${gbp(profile.weeklyBudget.buffer)} a week from the buffer slice gets you there without touching rent. Keep at least half of each shift for payday while you build it.`
  } else if (topic === 'pot') {
    answer = `You can Put In from £1 of test money. Your own pot balance is what matters here — the total Kalo Pot size stays internal. Lender share of fees is illustrative over 1 to 2 months, never guaranteed. Capital at risk. Active pot lenders can unlock the 1% Anytime Pay fee (max £1).`
  } else if (topic === 'payday-loan') {
    const loan = typicalPaydayLoanCost(split.cashNow)
    answer = `Taking ${gbp(split.cashNow)} through Anytime Pay on your current tier costs ${gbp(split.fee)}. A typical high-cost payday loan on the same amount is illustrated at about ${gbp(loan)}. That comparison is educational only, not a quote. Caps still apply: ${profile.mandatoryCapPercent}% hard cap on your pay.`
  } else {
    answer = `You are in the ${profile.bracketLabel} band, about ${gbp(profile.annualizedPay)} a year from ${gbp(profile.hourlyRate)} an hour and ${profile.weeklyHours} hours a week. Hard cap ${profile.mandatoryCapPercent}%. A typical shift is ${gbp(profile.typicalShiftPay)}. Ask me how much of a shift is safe to take, for a weekly budget, or how the 1% fee unlocks.`
  }
  return { answer: withDisclaimer(answer), topic, disclaimer: LEARN_DISCLAIMER }
}

export function coachUserPrompt(question: string, ctx: CoachContext): string {
  return [
    `Question: ${question.trim()}`,
    `Pay context (no personal identity):`,
    `- hourly rate: ${gbp(ctx.hourlyRate)}`,
    `- weekly hours: ${ctx.weeklyHours}`,
    `- annualised pay: ${gbp(ctx.annualizedPay)}`,
    `- pay bracket: ${PAY_BRACKET_LABEL[ctx.bracket]}`,
    `- hard cap: ${ctx.capPercent}%`,
    `- fee tier: ${ctx.feeTier}`,
    `- has active draws: ${ctx.hasActiveDraws ? 'yes' : 'no'}`,
    `- has a Kalo Pot balance: ${ctx.hasPotBalance ? 'yes' : 'no'}`,
    `Do not ask for or repeat names, emails, bank details or the total pot size.`,
  ].join('\n')
}
