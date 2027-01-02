import {
  DEFAULT_WEEKLY_HOURS,
  DEMO_HOURLY_RATE,
  FEE_TIER_RULES,
  LEARN_COACH_TAG,
  LEARN_DISCLAIMER,
  LESSONS,
  buildLearnProfile,
  clampHourlyRate,
  clampWeeklyHours,
  coachContextFromProfile,
  formatMoney,
  learnScenarios,
  simulatePaydaySplit,
  type LearnCoachDTO,
  type StateDTO,
} from '@kalo/shared'
import { useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Icon } from '@/components/Icon'
import { LearnSlider } from '@/components/LearnSlider'
import { T } from '@/components/Text'
import { Button, Chip, Field, Glass, KV, Notice, Progress, Row, Screen, Tag } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { gbp } from '@/lib/format'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

const RATE_CHIPS = [1100, 1350, 1800, 2500]
const HOUR_CHIPS = [16, 24, 32, 40]
const PERCENT_CHIPS = [25, 50, 75]
const STARTERS = [
  { id: 'safe', label: 'How much of my shift is safe to take?' },
  { id: 'budget', label: 'Build me a weekly budget on my pay' },
  { id: 'fee', label: 'How do I unlock the 1% fee?' },
]

function weeklyHoursFromState(s: StateDTO): number {
  const weekHours = s.earnedPay.windows.find((w) => w.window === 'week')?.hoursHundredths ?? 0
  if (weekHours > 0) return clampWeeklyHours(weekHours / 100)
  return DEFAULT_WEEKLY_HOURS
}

export default function Learn() {
  return <WithState>{(s, refetch, refreshing) => <LearnBody s={s} refetch={refetch} refreshing={refreshing} />}</WithState>
}

function LearnBody({ s, refetch, refreshing }: { s: StateDTO; refetch: () => void; refreshing: boolean }) {
  const linkedRate = s.earnedPay.linked ? s.earnedPay.hourlyRate : DEMO_HOURLY_RATE
  const [hourlyRate, setHourlyRate] = useState(linkedRate)
  const [weeklyHours, setWeeklyHours] = useState(() => weeklyHoursFromState(s))
  const [rateText, setRateText] = useState((linkedRate / 100).toFixed(2).replace(/\.00$/, ''))
  const [hoursText, setHoursText] = useState(String(weeklyHoursFromState(s)))
  const profile = useMemo(() => buildLearnProfile({ hourlyRate, weeklyHours }), [hourlyRate, weeklyHours])
  const C = useColors()
  const hasPotBalance = s.pot.myContribution > 0
  const hasActiveDraws = s.earnedPay.drawn > 0
  const feeTier = s.earnedPay.feeTier === 'pot_member' ? 'lender' : s.earnedPay.feeTier
  const [shiftEarnings, setShiftEarnings] = useState(profile.typicalShiftPay)
  const [withdrawPercent, setWithdrawPercent] = useState(50)
  const split = simulatePaydaySplit({
    shiftEarnings,
    withdrawPercent,
    hourlyRate: profile.hourlyRate,
    weeklyHours: profile.weeklyHours,
    feeTier,
  })
  const scenarios = useMemo(() => learnScenarios(profile), [profile])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [coachError, setCoachError] = useState<string | null>(null)
  const [thread, setThread] = useState<{ role: 'you' | 'coach'; text: string }[]>([])

  const applyRate = (pence: number) => {
    const next = clampHourlyRate(pence)
    setHourlyRate(next)
    setRateText((next / 100).toFixed(2).replace(/\.00$/, ''))
    const nextProfile = buildLearnProfile({ hourlyRate: next, weeklyHours })
    setShiftEarnings(nextProfile.typicalShiftPay)
  }
  const applyHours = (hours: number) => {
    const next = clampWeeklyHours(hours)
    setWeeklyHours(next)
    setHoursText(String(next))
    const nextProfile = buildLearnProfile({ hourlyRate, weeklyHours: next })
    setShiftEarnings(nextProfile.typicalShiftPay)
  }

  const score = scenarios.filter((sc) => {
    const picked = answers[sc.id]
    return sc.choices.find((c) => c.id === picked)?.correct
  }).length
  const doneCount = Object.keys(answers).length

  const ask = async (raw: string) => {
    const q = raw.trim()
    if (q.length < 2 || asking) return
    setAsking(true)
    setCoachError(null)
    setThread((t) => [...t, { role: 'you', text: q }])
    setQuestion('')
    try {
      const ctx = coachContextFromProfile(profile, { hasActiveDraws, hasPotBalance, regularOnTime: s.earnedPay.settledDrawCount >= 3 })
      const res = await api<LearnCoachDTO>('POST', '/api/learn/coach', {
        body: {
          question: q,
          hourlyRate: ctx.hourlyRate,
          weeklyHours: ctx.weeklyHours,
          capPercent: ctx.capPercent,
          hasActiveDraws: ctx.hasActiveDraws,
          hasPotBalance: ctx.hasPotBalance,
          feeTier: ctx.feeTier,
        },
        timeoutMs: 20_000,
      })
      setThread((t) => [...t, { role: 'coach', text: res.answer }])
    } catch (e) {
      setCoachError(errorMessage(e))
    } finally {
      setAsking(false)
    }
  }

  return (
    <Screen testID="learn" onRefresh={refetch} refreshing={refreshing}>
      <View style={{ gap: 4 }}>
        <T v="eyebrow">Learn</T>
        <T v="title">Money, on your pay</T>
        <T v="muted">
          Short, hands-on lessons that use your hourly rate. Tweak the numbers if you want to try a what-if. Educational only. This prototype uses test money
          only.
        </T>
      </View>

      <Notice tone="info" testID="learn-disclaimer" title={LEARN_COACH_TAG}>
        {LEARN_DISCLAIMER}
      </Notice>

      <Glass testID="learn-profile">
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="eyebrow">Your pay picture</T>
          <Tag tone="good">{profile.bracketLabel}</Tag>
        </Row>
        <T v="h3" testID="learn-annualized">
          About {gbp(profile.annualizedPay)} a year
        </T>
        <T v="muted" style={{ fontSize: 14 }}>
          {gbp(profile.hourlyRate)} an hour · {profile.weeklyHours} hours a week · hard cap {profile.mandatoryCapPercent}%
        </T>
        <KV k="Typical shift" v={`${profile.typicalShiftHours}h · ${gbp(profile.typicalShiftPay)}`} testID="learn-typical-shift" />
        <KV k="First buffer target" v={gbp(profile.bufferTarget)} testID="learn-buffer-target" />
        <T v="label">Hourly rate</T>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {RATE_CHIPS.map((rate) => (
            <Chip
              key={rate}
              testID={`learn-rate-${rate}`}
              label={formatMoney(rate).replace('.00', '')}
              selected={hourlyRate === rate}
              onPress={() => applyRate(rate)}
            />
          ))}
        </View>
        <Field
          testID="learn-rate-input"
          label="Or type an hourly rate"
          prefix="£"
          value={rateText}
          onChangeText={setRateText}
          keyboardType="decimal-pad"
          inputMode="decimal"
          onBlur={() => {
            const n = Number(rateText)
            if (Number.isFinite(n) && n > 0) applyRate(Math.round(n * 100))
            else setRateText((hourlyRate / 100).toFixed(2).replace(/\.00$/, ''))
          }}
        />
        <T v="label">Weekly hours</T>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {HOUR_CHIPS.map((hours) => (
            <Chip key={hours} testID={`learn-hours-${hours}`} label={`${hours}h`} selected={weeklyHours === hours} onPress={() => applyHours(hours)} />
          ))}
        </View>
        <Field
          testID="learn-hours-input"
          label="Or type weekly hours"
          value={hoursText}
          onChangeText={setHoursText}
          keyboardType="decimal-pad"
          inputMode="decimal"
          onBlur={() => {
            const n = Number(hoursText)
            if (Number.isFinite(n) && n > 0) applyHours(n)
            else setHoursText(String(weeklyHours))
          }}
        />
        {profile.tips.map((tip) => (
          <T key={tip} v="small">
            {tip}
          </T>
        ))}
      </Glass>

      <Glass testID="learn-simulator">
        <T v="eyebrow">Payday split</T>
        <T v="h3">See cash now vs payday</T>
        <T v="muted" style={{ fontSize: 14 }}>
          Slide the shift and the take. Your {profile.mandatoryCapPercent}% cap is already baked in.
        </T>
        <KV k="This shift" v={gbp(shiftEarnings)} testID="learn-shift-earnings" />
        <LearnSlider
          testID="learn-shift-slider"
          label="Shift earnings"
          min={Math.max(20_00, Math.floor(profile.hourlyRate * 4))}
          max={Math.max(profile.typicalShiftPay * 2, profile.hourlyRate * 12)}
          step={50}
          value={shiftEarnings}
          onChange={setShiftEarnings}
        />
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {[4, profile.typicalShiftHours, 10].map((hours) => {
            const amount = Math.round(profile.hourlyRate * hours)
            return (
              <Chip
                key={hours}
                testID={`learn-shift-${hours}h`}
                label={`${hours}h · ${gbp(amount)}`}
                selected={shiftEarnings === amount}
                onPress={() => setShiftEarnings(amount)}
              />
            )
          })}
        </View>
        <KV k="Take now" v={`${split.withdrawPercent}%`} testID="learn-withdraw-percent" />
        <LearnSlider
          testID="learn-percent-slider"
          label={`Withdrawal percent, max ${profile.mandatoryCapPercent}%`}
          min={0}
          max={profile.mandatoryCapPercent}
          step={5}
          value={Math.min(withdrawPercent, profile.mandatoryCapPercent)}
          onChange={setWithdrawPercent}
        />
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {PERCENT_CHIPS.filter((p) => p <= profile.mandatoryCapPercent).map((p) => (
            <Chip key={p} testID={`learn-percent-${p}`} label={`${p}%`} selected={split.withdrawPercent === p} onPress={() => setWithdrawPercent(p)} />
          ))}
        </View>
        {split.clamped ? (
          <T v="small" testID="learn-cap-clamp">
            That take is above your {profile.mandatoryCapPercent}% cap, so the simulator holds it there.
          </T>
        ) : null}
        {profile.recommendFifty && split.withdrawPercent > 50 ? (
          <T v="small" testID="learn-keep-fifty">
            You can take this, but keeping at least 50% for payday is the safer default.
          </T>
        ) : null}
        <KV k="Cash now" v={gbp(split.cashNow)} strong testID="learn-cash-now" />
        <KV k={`Fee (${FEE_TIER_RULES[feeTier].percentLabel}, max ${FEE_TIER_RULES[feeTier].capLabel})`} v={gbp(split.fee)} testID="learn-fee" />
        <KV k="Still lands on payday" v={gbp(split.paydayRemaining)} testID="learn-payday-remaining" />
        <KV k="Saved vs typical payday loan" v={gbp(split.savedVsPaydayLoan)} testID="learn-saved-vs-loan" />
        <T v="fine">Payday-loan comparison is illustrative (about 24% of the amount). Anytime Pay fees are capped percentages, not compounding interest.</T>
      </Glass>

      <Glass testID="learn-scenarios">
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="eyebrow">Quick scenarios</T>
          <T v="small" testID="learn-score">
            {score}/{scenarios.length} right · {doneCount}/{scenarios.length} done
          </T>
        </Row>
        <Progress value={doneCount / scenarios.length} />
        {scenarios.map((scenario) => {
          const picked = answers[scenario.id]
          const choice = scenario.choices.find((c) => c.id === picked)
          return (
            <View key={scenario.id} testID={`learn-scenario-${scenario.id}`} style={{ gap: S.sm }}>
              <T v="h3">{scenario.title}</T>
              <T v="muted" style={{ fontSize: 14 }}>
                {scenario.prompt}
              </T>
              {scenario.choices.map((c) => (
                <Pressable
                  key={c.id}
                  testID={`learn-choice-${scenario.id}-${c.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={c.label}
                  onPress={() => setAnswers((prev) => ({ ...prev, [scenario.id]: c.id }))}
                  style={{
                    minHeight: 48,
                    padding: S.md,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: picked === c.id ? C.accentHi : C.line2,
                    backgroundColor: picked === c.id ? C.accentBg : C.ghost,
                  }}
                >
                  <T v="muted" style={{ fontSize: 14, color: C.onDark }}>
                    {c.label}
                  </T>
                </Pressable>
              ))}
              {choice ? (
                <Notice
                  tone={choice.correct ? 'good' : 'warn'}
                  testID={`learn-feedback-${scenario.id}`}
                  title={choice.correct ? 'Yes — that fits this pay' : 'Not quite'}
                >
                  {choice.explanation}
                </Notice>
              ) : null}
            </View>
          )
        })}
        {doneCount === scenarios.length ? (
          <T v="small" testID="learn-complete">
            Scenarios complete. Educational only — not financial advice.
          </T>
        ) : null}
      </Glass>

      <Glass testID="learn-coach">
        <T v="eyebrow">Ask Kalo AI Coach</T>
        <T v="h3">Plain answers on your pay</T>
        <Tag>{LEARN_COACH_TAG}</Tag>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {STARTERS.map((chip) => (
            <Chip key={chip.id} testID={`learn-coach-chip-${chip.id}`} label={chip.label} onPress={() => void ask(chip.label)} />
          ))}
        </View>
        {thread.map((m, i) => (
          <View
            key={`${m.role}-${i}`}
            testID={m.role === 'coach' ? 'learn-coach-reply' : 'learn-coach-you'}
            style={{
              alignSelf: m.role === 'you' ? 'flex-end' : 'flex-start',
              maxWidth: '92%',
              padding: S.md,
              borderRadius: 16,
              backgroundColor: m.role === 'you' ? C.accentBg : C.ghost,
              borderWidth: 1,
              borderColor: C.line,
            }}
          >
            <T v="small" style={{ color: C.onDark2 }}>
              {m.text}
            </T>
          </View>
        ))}
        {coachError ? (
          <T v="small" testID="learn-coach-error" style={{ color: C.danger }}>
            {coachError}
          </T>
        ) : null}
        <Field
          testID="learn-coach-input"
          label="Ask a money question"
          value={question}
          onChangeText={setQuestion}
          placeholder="How much of my shift is safe to take?"
          onSubmitEditing={() => void ask(question)}
          returnKeyType="send"
        />
        <Button
          testID="learn-coach-send"
          label={asking ? 'Asking…' : 'Ask the coach'}
          loading={asking}
          onPress={() => void ask(question)}
          disabled={question.trim().length < 2}
        />
      </Glass>

      {LESSONS.map((lesson) => (
        <Glass key={lesson.id} testID={`lesson-${lesson.id}`}>
          <T v="h3">{lesson.title}</T>
          <T v="muted" style={{ fontSize: 14 }}>
            {lesson.body}
          </T>
        </Glass>
      ))}
      <Glass>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="alert" size={18} color={C.warn} />
          <T v="small" style={{ flex: 1 }}>
            Capital at risk. Kalo Capital is not authorised by the FCA. No real money, credit or wages move in this prototype.
          </T>
        </Row>
      </Glass>
    </Screen>
  )
}
