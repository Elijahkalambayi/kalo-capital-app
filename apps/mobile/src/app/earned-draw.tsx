import { earnedAccessFee, lessonById, parseAmount, type StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { FeeRate, WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Empty, Glass, KV, Notice, Screen } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp, earnedPayHours } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'

export default function EarnedDraw() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Take earned pay" close />
      <WithState>
        {(s) =>
          s.earnedPay.linked ? (
            <Draw s={s} />
          ) : (
            <Screen>
              <Empty
                icon="briefcase"
                title="Link work first"
                body="Link a demo payroll or paycheck so Kalo can see finished shifts."
                action={<Button small label="Link work" onPress={() => router.replace('/link-work')} />}
              />
            </Screen>
          )
        }
      </WithState>
    </View>
  )
}

function Draw({ s }: { s: StateDTO }) {
  const toast = useToast()
  const e = s.earnedPay
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<string | null>(null)
  const [done, setDone] = useState<{ amount: number; fee: number; remaining: number; deduction: number; feeLabel: string } | null>(null)
  const m = useKaloMutation<{ amount: number; currency: 'GBP' }, { amount: number; fee: number; paydayRemaining: number; paydayDeduction: number }>(
    'POST',
    '/v1/me/earned/draw',
  )
  const parsed = parseAmount(raw)
  const previewDraw = parsed.ok ? parsed.amount : 0
  const previewFee = previewDraw ? earnedAccessFee(previewDraw, e.feeTier) : 0
  const remainingAfter = Math.max(0, e.expectedPay - e.drawn - e.feesOwed - previewDraw - previewFee)

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, s.limits.minEarnedDraw, e.availableNow, 'That’s more than you can take right now')
    if (!v.ok) return setError(v.error)
    m.run(
      { amount: v.amount, currency: 'GBP' },
      {
        onSuccess: (r) => {
          setDone({
            amount: v.amount,
            fee: r.result.fee,
            remaining: r.result.paydayRemaining,
            deduction: r.result.paydayDeduction,
            feeLabel: e.feeLabel,
          })
          toast(r.message)
        },
        onError: (err) =>
          err instanceof ApiError && err.fields.amount ? setError(err.fields.amount) : setForm(err instanceof ApiError ? err.message : 'Something went wrong.'),
      },
    )
  }

  if (done) {
    return (
      <Screen testID="earned-draw-done" padTop={false}>
        <Glass>
          <T v="h3">Pay added to your wallet</T>
          <KV k="Added to wallet" v={gbp(done.amount)} strong />
          <KV k={done.feeLabel} v={gbp(done.fee)} testID="earned-confirm-fee" />
          <KV k="Comes off payday" v={gbp(done.deduction)} />
          <KV k="Left on payday" v={gbp(done.remaining)} testID="earned-confirm-remaining" />
        </Glass>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    )
  }

  return (
    <Screen testID="earned-draw-screen" padTop={false}>
      <Glass>
        <T v="eyebrow">Ready to take now</T>
        <T v="display" style={{ fontSize: 32 }} testID="earned-draw-available">
          {gbp(e.availableNow)}
        </T>
        {e.unlockHint ? <T v="small">{e.unlockHint}</T> : null}
        <KV k="Finished shifts" v={String(e.completedShifts)} />
        <KV k="Pay from finished shifts" v={gbp(e.verifiedEarnings)} />
        <KV k="Tips and bonuses wait for payday" v={gbp(e.excludedTips + e.excludedBonuses)} />
        <KV k="Your safety limit" v={`${e.mandatoryCapPercent}%`} />
        <KV k="Your own lower limit" v={`${e.optionalCapPercent}%`} />
        <KV k="You can take up to" v={`${e.capPercent}% of ${e.window}`} />
        <KV k="Already taken" v={gbp(e.drawnInWindow)} />
        <KV k="Hours worked" v={earnedPayHours(e.windows.find((w) => w.window === e.window)?.hoursHundredths ?? 0)} />
        {e.recommendFifty ? (
          <T v="small" testID="earned-draw-recommend">
            We recommend not taking more than 50% of daily or weekly earnings, even if your safety limit is 75%.
          </T>
        ) : (
          <T v="small">Your yearly pay is at or below the living-wage line, so Anytime Pay cannot go above 50%.</T>
        )}
      </Glass>
      <FeeRate e={e} />
      <Glass testID="payday-breakdown">
        <T v="h3">What comes off payday</T>
        <KV k="Expected payday" v={gbp(e.expectedPay)} />
        <KV k="Taken so far" v={gbp(e.drawn)} />
        <KV k="Fees so far" v={gbp(e.feesOwed)} />
        <KV k="This time" v={previewDraw ? gbp(previewDraw) : '—'} />
        <KV k={e.feeLabel} v={previewFee ? gbp(previewFee) : e.feeLabel} testID="earned-fee" />
        <KV k="Left on payday" v={gbp(remainingAfter)} strong />
        <T v="fine">{lessonById('fee').body} Tips and bonuses arrive in this paycheck. This demo does not move real wages.</T>
      </Glass>
      <AmountInput
        testID="earned-amount"
        value={raw}
        onChange={(t) => (setRaw(t), setError(undefined))}
        error={error}
        quick={[500, 1000, 2500, e.availableNow].filter((v, i, a) => v <= e.availableNow && a.indexOf(v) === i)}
        hint={`From ${gbp(s.limits.minEarnedDraw)}. Paid from the Kalo Pot. Comes off payday.`}
      />
      {form ? <Notice tone="bad">{form}</Notice> : null}
      <Button
        testID="earned-submit"
        label="Take pay now"
        icon="arrowRight"
        loading={m.isPending}
        onPress={submit}
        disabled={e.availableNow < s.limits.minEarnedDraw}
      />
    </Screen>
  )
}
