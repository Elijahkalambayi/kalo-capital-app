import { earnedAccessFee, lessonById, parseAmount, type StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { AmountInput, checkAmount } from '@/components/AmountInput'
import { FeeRate, WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { TermsReminder } from '@/components/TermsBits'
import { Button, Empty, Glass, KV, Notice, Screen } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { gbp, earnedPayHours } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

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
                body="Connect your job with an employer invite code so Kalo can see finished shifts."
                action={<Button small label="Connect Your Job" onPress={() => router.replace('/connect-job')} />}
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
  const C = useColors()
  const e = s.earnedPay
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [form, setForm] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState<{ amount: number; fee: number; remaining: number; deduction: number; feeLabel: string } | null>(null)
  const m = useKaloMutation<{ amount: number; currency: 'GBP' }, { amount: number; fee: number; paydayRemaining: number; paydayDeduction: number }>(
    'POST',
    '/v1/me/earned/draw',
  )
  const parsed = parseAmount(raw)
  const previewDraw = parsed.ok ? parsed.amount : 0
  const previewFee = previewDraw ? earnedAccessFee(previewDraw, e.feeTier) : 0
  const remainingAfter = Math.max(0, e.expectedPay - e.drawn - e.feesOwed - previewDraw - previewFee)
  const checked = checkAmount(raw, s.limits.minEarnedDraw, e.availableNow, 'That’s more than your earned pay available now')

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, s.limits.minEarnedDraw, e.availableNow, 'That’s more than you can take right now')
    if (!v.ok) return setError(v.error)
    if (!confirming) {
      setConfirming(true)
      return
    }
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
          <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.md }}>
            <Icon name="check" size={32} color={C.accentHi} />
            <T v="h2">Pay added to your wallet</T>
            <T v="muted" style={{ textAlign: 'center' }}>
              Test money is in your wallet. The draw and fee come off payday.
            </T>
          </View>
          <KV k="Added to wallet" v={gbp(done.amount)} strong />
          <KV k={done.feeLabel} v={gbp(done.fee)} testID="earned-confirm-fee" />
          <KV k="Comes off payday" v={gbp(done.deduction)} />
          <KV k="Left on payday" v={gbp(done.remaining)} testID="earned-confirm-remaining" />
        </Glass>
        <TermsReminder testID="earned-terms">
          {`${e.feeLabel}. The fee does not grow like a payday loan. It comes off your next regular paycheck. Test money only.`}
        </TermsReminder>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    )
  }

  if (confirming && checked.ok) {
    const fee = earnedAccessFee(checked.amount, e.feeTier)
    return (
      <Screen testID="earned-draw-confirm" padTop={false}>
        <Glass>
          <T v="eyebrow">Check this draw</T>
          <T v="h2">Draw {gbp(checked.amount)}?</T>
          <T v="muted">The fee is shown up front. This prototype does not move real wages.</T>
          <KV k="Amount" v={gbp(checked.amount)} strong />
          <KV k={e.feeLabel} v={gbp(fee)} testID="earned-fee" />
          <KV k="Added to wallet" v={gbp(checked.amount)} />
          <KV k="Coming off payday" v={gbp(checked.amount + fee)} />
          <KV k="Left on payday after this" v={gbp(Math.max(0, e.expectedPay - e.drawn - e.feesOwed - checked.amount - fee))} />
        </Glass>
        {form ? <Notice tone="bad">{form}</Notice> : null}
        <Button testID="earned-confirm-submit" label="Confirm draw" icon="arrowRight" loading={m.isPending} onPress={submit} />
        <Button variant="ghost" label="Change amount" onPress={() => setConfirming(false)} />
      </Screen>
    )
  }

  return (
    <Screen testID="earned-draw-screen" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">Get paid now</T>
        <T v="muted">Enter how much of your available earned pay to draw. You will see the fee before you confirm.</T>
      </View>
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
        <TermsReminder testID="earned-draw-terms">{`${e.feeRule} See the Terms for the full Anytime Pay rules.`}</TermsReminder>
      </Glass>
      <AmountInput
        testID="earned-amount"
        value={raw}
        onChange={(t) => (setRaw(t), setError(undefined), setConfirming(false))}
        error={error}
        quick={[500, 1000, 2500, e.availableNow].filter((v, i, a) => v <= e.availableNow && a.indexOf(v) === i)}
        hint={`From ${gbp(s.limits.minEarnedDraw)}. Paid from the Kalo Pot. Comes off payday.`}
      />
      {form ? <Notice tone="bad">{form}</Notice> : null}
      <Button
        testID="earned-submit"
        label="Review draw"
        icon="arrowRight"
        loading={m.isPending}
        onPress={submit}
        disabled={e.availableNow < s.limits.minEarnedDraw}
      />
    </Screen>
  )
}
