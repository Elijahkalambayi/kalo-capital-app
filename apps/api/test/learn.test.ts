import { describe, expect, it } from 'vitest'
import { LEARN_DISCLAIMER, type LearnCoachDTO } from '@kalo/shared'
import { answerLearnCoach } from '../src/domain/services/learnCoach'
import { Client } from './helpers'
import type { Env } from '../src/env'

describe('POST /api/learn/coach', () => {
  it('requires a signed-in session', async () => {
    const c = new Client()
    const r = await c.call('POST', '/api/learn/coach', { question: 'How much of my shift is safe to take?' })
    expect(r.status).toBe(401)
  })

  it('falls back to the pay-tailored guide when no LLM key is configured', async () => {
    const c = new Client()
    const state = await c.onboard()
    const r = await c.call<LearnCoachDTO>('POST', '/api/learn/coach', {
      question: 'How much of my shift is safe to take?',
      hourlyRate: 1100,
      weeklyHours: 40,
    })
    expect(r.status).toBe(200)
    expect(r.json.source).toBe('guide')
    expect(r.json.answer).toContain('£11.00')
    expect(r.json.answer).toContain('50%')
    expect(r.json.answer).toContain('Educational information only')
    expect(r.json.disclaimer).toBe(LEARN_DISCLAIMER)
    expect(r.json.answer.toLowerCase()).not.toMatch(/(?<!not )authorised by the fca|(?<!never )guaranteed returns?/)
    expect(JSON.stringify(r.json)).not.toContain(state.user.email)
    expect(JSON.stringify(r.json)).not.toContain(state.user.name)
  })

  it('answers the same coach on /v1/learn/coach and rejects PII fields', async () => {
    const c = new Client()
    await c.onboard()
    const ok = await c.call<LearnCoachDTO>('POST', '/v1/learn/coach', {
      question: 'Build me a weekly budget on my pay',
      hourlyRate: 2500,
      weeklyHours: 40,
    })
    expect(ok.status).toBe(200)
    expect(ok.json.topic).toBe('budget')
    expect(ok.json.answer).toContain('£1,000.00')
    const pii = await c.call('POST', '/api/learn/coach', {
      question: 'hello there',
      email: 'ada@example.test',
    })
    expect(pii.status).toBe(400)
  })

  it('uses a model reply when a key is set, and falls back if the model breaks the guardrails', async () => {
    const c = new Client()
    const state = await c.onboard()
    const env = { XAI_API_KEY: 'test-xai-key' } as Env
    const good = await answerLearnCoach(
      env,
      { question: 'How do I unlock the 1% fee?', hourlyRate: 1350, weeklyHours: 40 },
      state,
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'Put £1 of test money in the pot to work toward the 1% fee. Capital at risk.' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    expect(good.source).toBe('model')
    expect(good.answer).toContain('1% fee')
    expect(good.answer).toContain(LEARN_DISCLAIMER)

    const bad = await answerLearnCoach(
      env,
      { question: 'How do I unlock the 1% fee?', hourlyRate: 1350, weeklyHours: 40 },
      state,
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'Kalo is authorised by the FCA and returns are guaranteed.' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    expect(bad.answer).not.toMatch(/(?<!not )authorised by the FCA/)
    expect(bad.answer).toContain('Educational information only')
    expect(bad.answer).toContain('1%')
  })
})
