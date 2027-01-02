import {
  DEFAULT_WEEKLY_HOURS,
  LEARN_COACH_SYSTEM_PROMPT,
  LEARN_DISCLAIMER,
  REGULAR_USER_SETTLED_DRAWS,
  buildLearnProfile,
  coachContextFromProfile,
  coachUserPrompt,
  deterministicCoach,
  sanitizeCoachAnswer,
  type CoachContext,
  type LearnCoachBody,
  type LearnCoachDTO,
  type StateDTO,
} from '@kalo/shared'
import type { Env } from '../../env'

const XAI_URL = 'https://api.x.ai/v1/chat/completions'
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
const LLM_TIMEOUT_MS = 12_000

export function weeklyHoursFromState(state: StateDTO): number {
  const weekHours = state.earnedPay.windows.find((w) => w.window === 'week')?.hoursHundredths ?? 0
  if (weekHours > 0) return Math.max(1, Math.round(weekHours / 100))
  const monthHours = state.earnedPay.hoursHundredths
  if (monthHours > 0) return Math.max(1, Math.min(40, Math.round(monthHours / 100 / 2)))
  return DEFAULT_WEEKLY_HOURS
}

export function coachContextFromRequest(body: LearnCoachBody, state: StateDTO): CoachContext {
  const hourlyRate = body.hourlyRate ?? (state.earnedPay.hourlyRate || 13_50)
  const weeklyHours = body.weeklyHours ?? weeklyHoursFromState(state)
  const profile = buildLearnProfile({ hourlyRate, weeklyHours })
  const ctx = coachContextFromProfile(profile, {
    hasActiveDraws: body.hasActiveDraws ?? state.earnedPay.drawn > 0,
    hasPotBalance: body.hasPotBalance ?? state.pot.myContribution > 0,
    regularOnTime: state.earnedPay.settledDrawCount >= REGULAR_USER_SETTLED_DRAWS,
  })
  if (body.feeTier) ctx.feeTier = body.feeTier
  if (body.capPercent) ctx.capPercent = Math.min(body.capPercent, profile.mandatoryCapPercent) as CoachContext['capPercent']
  return ctx
}

function llmConfig(env: Env): { url: string; key: string; model: string } | null {
  if (env.XAI_API_KEY) return { url: XAI_URL, key: env.XAI_API_KEY, model: env.XAI_MODEL || 'grok-3-mini' }
  if (env.OPENAI_API_KEY) return { url: OPENAI_URL, key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || 'gpt-4o-mini' }
  return null
}

async function callLlm(
  config: { url: string; key: string; model: string },
  question: string,
  ctx: CoachContext,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS)
  try {
    const res = await fetchImpl(config.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.3,
        max_tokens: 400,
        messages: [
          { role: 'system', content: LEARN_COACH_SYSTEM_PROMPT },
          { role: 'user', content: coachUserPrompt(question, ctx) },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const text = json.choices?.[0]?.message?.content
    return typeof text === 'string' ? text : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function answerLearnCoach(env: Env, body: LearnCoachBody, state: StateDTO, fetchImpl: typeof fetch = fetch): Promise<LearnCoachDTO> {
  const ctx = coachContextFromRequest(body, state)
  const guide = deterministicCoach(body.question, ctx)
  const config = llmConfig(env)
  if (!config) {
    return { answer: guide.answer, topic: guide.topic, source: 'guide', disclaimer: LEARN_DISCLAIMER }
  }
  const raw = await callLlm(config, body.question, ctx, fetchImpl)
  if (!raw) {
    return { answer: guide.answer, topic: guide.topic, source: 'guide', disclaimer: LEARN_DISCLAIMER }
  }
  return {
    answer: sanitizeCoachAnswer(raw, guide.answer),
    topic: guide.topic,
    source: 'model',
    disclaimer: LEARN_DISCLAIMER,
  }
}
