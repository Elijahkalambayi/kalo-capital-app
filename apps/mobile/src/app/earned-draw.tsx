import { earnedAccessFee, lessonById, parseAmount, type StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { TermsReminder } from '@/components/TermsBits'
import { Button, Empty, Glass, KV, Notice, Screen } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp, earnedPayHours } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'

export default function EarnedDraw() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Draw earned pay" close />
      <WithState>
        {(s) =>
          s.earnedPay.linked ? (
            <Draw s={s} />
          ) : (
            <Screen>
              <Empty
                icon="briefcase"
                title="Link work first"
                body="Connect a demo payroll provider or Open Banking to see earned pay."
                action={<Button small label="Link Work" onPress={() => router.replace('/link-work')} />}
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
  const [done, setDone] = useState<{ amount: number; fee: number; remaining: number; deduction: number } | null>(null)
  const m = useKaloMutation<{ amount: number; currency: 'GBP' }, { amount: number; fee: number; paydayRemaining: number; paydayDeduction: number }>(
    'POST',
    '/v1/me/earned/draw',
  )
  const parsed = parseAmount(raw)
  const previewDraw = parsed.ok ? parsed.amount : 0
  const previewFee = previewDraw ? earnedAccessFee(previewDraw) : 0
  const remainingAfter = Math.max(0, e.expectedPay - e.drawn - e.feesOwed - previewDraw - previewFee)

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, s.limits.minEarnedDraw, e.availableNow, 'That’s more than your earned pay available now')
    if (!v.ok) return setError(v.error)
    m.run(
      { amount: v.amount, currency: 'GBP' },
      {
        onSuccess: (r) => {
          setDone({ amount: v.amount, fee: r.result.fee, remaining: r.result.paydayRemaining, deduction: r.result.paydayDeduction })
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
          <T v="h3">Drawn instantly</T>
          <KV k="Added to wallet" v={gbp(done.amount)} strong />
          <KV k="Draw fee" v={gbp(done.fee)} testID="earned-confirm-fee" />
          <KV k="Deducted on payday" v={gbp(done.deduction)} />
          <KV k="Remaining payday payout" v={gbp(done.remaining)} testID="earned-confirm-remaining" />
        </Glass>
        <TermsReminder testID="earned-terms">
          This draw costs 2%, never more than £2. The fee does not grow like a payday loan. It comes off your next regular paycheck. Test money only.
        </TermsReminder>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    )
  }

  return (
    <Screen testID="earned-draw-screen" padTop={false}>
      <Glass>
        <T v="eyebrow">Available to Draw Now</T>
        <T v="display" style={{ fontSize: 32 }} testID="earned-draw-available">
          {gbp(e.availableNow)}
        </T>
        {e.unlockHint ? <T v="small">{e.unlockHint}</T> : null}
        <KV k="Punched shifts" v={String(e.completedShifts)} />
        <KV k="Verified base earnings" v={gbp(e.verifiedEarnings)} />
        <KV k="Tips and bonuses held for payday" v={gbp(e.excludedTips + e.excludedBonuses)} />
        <KV k="Hard cap" v={`${e.mandatoryCapPercent}%`} />
        <KV k="Optional cap" v={`${e.optionalCapPercent}%`} />
        <KV k="Effective cap" v={`${e.capPercent}% of ${e.window}`} />
        <KV k="Already drawn" v={gbp(e.drawnInWindow)} />
        <KV k="Verified hours" v={earnedPayHours(e.windows.find((w) => w.window === e.window)?.hoursHundredths ?? 0)} />
        {e.recommendFifty ? (
          <T v="small" testID="earned-draw-recommend">
            We recommend not withdrawing more than 50% of daily or weekly earnings, even if your hard cap is 75%.
          </T>
        ) : (
          <T v="small">Your annual pay is at or below the living-wage line, so Anytime Pay cannot go above 50%.</T>
        )}
      </Glass>
      <Glass testID="payday-breakdown">
        <T v="h3">Payday deduction</T>
        <KV k="Expected paycheck" v={gbp(e.expectedPay)} />
        <KV k="Drawn so far" v={gbp(e.drawn)} />
        <KV k="Fees so far" v={gbp(e.feesOwed)} />
        <KV k="This draw" v={previewDraw ? gbp(previewDraw) : '—'} />
        <KV k="Draw fee (2%, max £2)" v={previewFee ? gbp(previewFee) : '2%, never more than £2'} testID="earned-fee" />
        <KV k="Remaining payday payout" v={gbp(remainingAfter)} strong />
        <T v="fine">{lessonById('fee').body} Tips and bonuses arrive in this paycheck. This prototype does not move real wages.</T>
        <TermsReminder testID="earned-draw-terms">Each draw costs 2%, capped at £2. See the Terms for the full Anytime Pay rules.</TermsReminder>
      </Glass>
      <AmountInput
        testID="earned-amount"
        value={raw}
        onChange={(t) => (setRaw(t), setError(undefined))}
        error={error}
        quick={[500, 1000, 2500, e.availableNow].filter((v, i, a) => v <= e.availableNow && a.indexOf(v) === i)}
        hint={`From ${gbp(s.limits.minEarnedDraw)}. Instant from the Kalo Pot.`}
      />
      {form ? <Notice tone="bad">{form}</Notice> : null}
      <Button
        testID="earned-submit"
        label="Draw Now"
        icon="arrowRight"
        loading={m.isPending}
        onPress={submit}
        disabled={e.availableNow < s.limits.minEarnedDraw}
      />
    </Screen>
  )
}
