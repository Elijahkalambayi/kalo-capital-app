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
import { tr, tx, useLanguage } from '@/i18n'

export default function EarnedDraw() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Take earned pay')} close />
      <WithState>
        {(s) =>
          s.earnedPay.linked ? (
            <Draw s={s} />
          ) : (
            <Screen>
              <Empty
                icon="briefcase"
                title={tr('Link work first')}
                body={tr('Connect your job with an employer invite code so Kalo can see finished shifts.')}
                action={<Button small label={tr('Connect Your Job')} onPress={() => router.replace('/connect-job')} />}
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
  const checked = checkAmount(raw, s.limits.minEarnedDraw, e.availableNow, tr('That’s more than your earned pay available now'))

  const submit = () => {
    setForm(null)
    const v = checkAmount(raw, s.limits.minEarnedDraw, e.availableNow, tr('That’s more than you can take right now'))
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
          err instanceof ApiError && err.fields.amount
            ? setError(err.fields.amount)
            : setForm(err instanceof ApiError ? err.message : tr('Something went wrong.')),
      },
    )
  }

  if (done) {
    return (
      <Screen testID="earned-draw-done" padTop={false}>
        <Glass>
          <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.md }}>
            <Icon name="check" size={32} color={C.accentHi} />
            <T v="h2">{tr('Pay added to your wallet')}</T>
            <T v="muted" style={{ textAlign: 'center' }}>
              {' '}
              {tr('Test money is in your wallet. The draw and fee come off payday.')}{' '}
            </T>
          </View>
          <KV k={tr('Added to wallet')} v={gbp(done.amount)} strong />
          <KV k={tx(done.feeLabel)} v={gbp(done.fee)} testID="earned-confirm-fee" />
          <KV k={tr('Comes off payday')} v={gbp(done.deduction)} />
          <KV k={tr('Left on payday')} v={gbp(done.remaining)} testID="earned-confirm-remaining" />
        </Glass>
        <TermsReminder testID="earned-terms">
          {tr('{{1}}. The fee does not grow like a payday loan. It comes off your next regular paycheck. Test money only.', { '1': tx(e.feeLabel) })}
        </TermsReminder>
        <Button label={tr('Done')} onPress={() => router.back()} />
      </Screen>
    )
  }

  if (confirming && checked.ok) {
    const fee = earnedAccessFee(checked.amount, e.feeTier)
    return (
      <Screen testID="earned-draw-confirm" padTop={false}>
        <Glass>
          <T v="eyebrow">{tr('Check this draw')}</T>
          <T v="h2">
            {tr('Draw')} {gbp(checked.amount)}?
          </T>
          <T v="muted">{tr('The fee is shown up front. This prototype does not move real wages.')}</T>
          <KV k={tr('Amount')} v={gbp(checked.amount)} strong />
          <KV k={tx(e.feeLabel)} v={gbp(fee)} testID="earned-fee" />
          <KV k={tr('Added to wallet')} v={gbp(checked.amount)} />
          <KV k={tr('Coming off payday')} v={gbp(checked.amount + fee)} />
          <KV k={tr('Left on payday after this')} v={gbp(Math.max(0, e.expectedPay - e.drawn - e.feesOwed - checked.amount - fee))} />
        </Glass>
        {form ? <Notice tone="bad">{form}</Notice> : null}
        <Button testID="earned-confirm-submit" label={tr('Confirm draw')} icon="arrowRight" loading={m.isPending} onPress={submit} />
        <Button variant="ghost" label={tr('Change amount')} onPress={() => setConfirming(false)} />
      </Screen>
    )
  }

  return (
    <Screen testID="earned-draw-screen" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">{tr('Get paid now')}</T>
        <T v="muted">{tr('Enter how much of your available earned pay to draw. You will see the fee before you confirm.')}</T>
      </View>
      <Glass>
        <T v="eyebrow">{tr('Ready to take now')}</T>
        <T v="display" style={{ fontSize: 32 }} testID="earned-draw-available">
          {gbp(e.availableNow)}
        </T>
        {e.unlockHint ? <T v="small">{tx(e.unlockHint)}</T> : null}
        <KV k={tr('Finished shifts')} v={String(e.completedShifts)} />
        <KV k={tr('Pay from finished shifts')} v={gbp(e.verifiedEarnings)} />
        <KV k={tr('Tips and bonuses wait for payday')} v={gbp(e.excludedTips + e.excludedBonuses)} />
        <KV k={tr('Your safety limit')} v={`${e.mandatoryCapPercent}%`} />
        <KV k={tr('Your own lower limit')} v={`${e.optionalCapPercent}%`} />
        <KV k={tr('You can take up to')} v={tr('{{1}}% of {{2}}', { '1': e.capPercent, '2': e.window })} />
        <KV k={tr('Already taken')} v={gbp(e.drawnInWindow)} />
        <KV k={tr('Hours worked')} v={earnedPayHours(e.windows.find((w) => w.window === e.window)?.hoursHundredths ?? 0)} />
        {e.recommendFifty ? (
          <T v="small" testID="earned-draw-recommend">
            {' '}
            {tr('We recommend not taking more than 50% of daily or weekly earnings, even if your safety limit is 75%.')}{' '}
          </T>
        ) : (
          <T v="small">{tr('Your yearly pay is at or below the living-wage line, so Anytime Pay cannot go above 50%.')}</T>
        )}
      </Glass>
      <FeeRate e={e} />
      <Glass testID="payday-breakdown">
        <T v="h3">{tr('What comes off payday')}</T>
        <KV k={tr('Expected payday')} v={gbp(e.expectedPay)} />
        <KV k={tr('Taken so far')} v={gbp(e.drawn)} />
        <KV k={tr('Fees so far')} v={gbp(e.feesOwed)} />
        <KV k={tr('This time')} v={previewDraw ? gbp(previewDraw) : '—'} />
        <KV k={tx(e.feeLabel)} v={previewFee ? gbp(previewFee) : tx(e.feeLabel)} testID="earned-fee" />
        <KV k={tr('Left on payday')} v={gbp(remainingAfter)} strong />
        <T v="fine">
          {tx(lessonById('fee').body)} {tr('Tips and bonuses arrive in this paycheck. This demo does not move real wages.')}
        </T>
        <TermsReminder testID="earned-draw-terms">{tr('{{1}} See the Terms for the full Anytime Pay rules.', { '1': tx(e.feeRule) })}</TermsReminder>
      </Glass>
      <AmountInput
        testID="earned-amount"
        value={raw}
        onChange={(t) => (setRaw(t), setError(undefined), setConfirming(false))}
        error={error}
        quick={[500, 1000, 2500, e.availableNow].filter((v, i, a) => v <= e.availableNow && a.indexOf(v) === i)}
        hint={tr('From {{1}}. Paid from the Kalo Pot. Comes off payday.', { '1': gbp(s.limits.minEarnedDraw) })}
      />
      {form ? <Notice tone="bad">{form}</Notice> : null}
      <Button
        testID="earned-submit"
        label={tr('Review draw')}
        icon="arrowRight"
        loading={m.isPending}
        onPress={submit}
        disabled={e.availableNow < s.limits.minEarnedDraw}
      />
    </Screen>
  )
}
