import type { CapPercent, EarningsWindow, StateDTO } from '@kalo/shared'
import { allowedOptionalCaps, lessonById } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Chip, Empty, Glass, KV, Screen } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { gbp, earnedPayHours } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'

const WINDOWS: EarningsWindow[] = ['day', 'week', 'month']

export default function TakeOut() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Get paid now" close />
      <WithState>{(s) => <Body s={s} />}</WithState>
    </View>
  )
}

function Body({ s }: { s: StateDTO }) {
  const e = s.earnedPay
  const toast = useToast()
  const prefs = useKaloMutation<{ capPercent: CapPercent; window: EarningsWindow }>('POST', '/v1/me/earned/prefs')
  const complete = useKaloMutation<{ shiftId: string }>('POST', '/v1/me/shifts/complete')
  const preview = useKaloMutation<Record<string, never>>('POST', '/v1/me/shifts/preview-empty')
  const demoRate = useKaloMutation<{ hourlyRate: 1100 | 1350 }>('POST', '/v1/me/work/demo-rate')
  const todayShift = e.shifts.find((sh) => sh.dayIndex === e.simDay && !sh.unlocked)
  const caps: CapPercent[] = e.linked ? allowedOptionalCaps(e.hourlyRate) : [25, 50]

  const setPrefs = (capPercent: CapPercent, window: EarningsWindow) => prefs.run({ capPercent, window }, { onError: (err) => toast(errorMessage(err), 'bad') })

  return (
    <Screen testID="take-out" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">Anytime Pay</T>
        <T v="muted">Draw your own verified earned pay before payday. This is test money. The fee is 2%, never more than £2.</T>
      </View>
      <Glass testID="borrower-privacy">
        <T v="h3">Your identity stays private</T>
        <T v="muted" style={{ fontSize: 14 }}>
          Lenders never see your name, employer or contact details. Kalo uses them only to verify your work.
        </T>
      </Glass>
      <Glass testID="earned-pay">
        <T v="eyebrow">Anytime Pay</T>
        <T v="h3">Available to Draw Now</T>
        {e.linked ? (
          <>
            <T v="display" style={{ fontSize: 32 }} testID="earned-available">
              {gbp(e.availableNow)}
            </T>
            <T v="small">This is your personal amount after caps. It is not the Kalo Pot total.</T>
            {e.unlockHint ? (
              <T v="small" testID="earned-unlock-hint">
                {e.unlockHint}
              </T>
            ) : null}
            <T v="small" testID="earned-punch-hint">
              {e.punchHint}
            </T>
            <KV k="Punched shifts in window" v={String(e.completedShifts)} testID="earned-completed-shifts" />
            <KV k="Verified base earnings" v={gbp(e.verifiedEarnings)} testID="earned-verified" />
            <KV k="Tips and bonuses held for payday" v={gbp(e.excludedTips + e.excludedBonuses)} testID="earned-excluded" />
            <KV k="Hard cap" v={`${e.mandatoryCapPercent}%`} testID="earned-mandatory-cap" />
            <KV k="Optional cap" v={`${e.optionalCapPercent}%`} testID="earned-optional-cap" />
            <KV k="Effective cap" v={`${e.capPercent}% · ${gbp(e.capAmount)}`} testID="earned-cap" />
            <KV k="Already drawn" v={gbp(e.drawnInWindow)} testID="earned-drawn" />
            <KV k="Verified hours" v={earnedPayHours(e.windows.find((w) => w.window === e.window)?.hoursHundredths ?? 0)} />
            <KV k="Annualized pay" v={gbp(e.annualizedPay)} testID="earned-annualized" />
            <KV k="Expected paycheck" v={gbp(e.expectedPay)} />
            <KV k="Payday deduction" v={gbp(e.paydayDeduction)} />
            <KV k="Remaining payday payout" v={gbp(e.paydayRemaining)} testID="earned-payday-remaining" />
            <T v="small" testID="earned-tier-copy">
              {e.belowLivingWage
                ? `Your annualized pay is ${gbp(e.annualizedPay)}, at or below the ${gbp(e.livingWageAnnual)} living-wage line. Anytime Pay is hard-capped at 50%. You cannot go above 50%.`
                : `Your annualized pay is ${gbp(e.annualizedPay)}, above the ${gbp(e.livingWageAnnual)} living-wage line. You can withdraw up to 75% if you choose. We still recommend not taking more than 50% of daily or weekly earnings.`}
            </T>
            {e.recommendFifty ? (
              <T v="small" testID="earned-recommend-fifty">
                Personalized recommendation: keep at least half of daily or weekly earnings for payday. A 75% cap is available, but 50% is the safer default.
              </T>
            ) : null}
            <T v="small">Linked via {e.connectorLabel} (simulated). Instant pay counts punched base wages only.</T>
            <View style={{ gap: S.sm }}>
              <T v="eyebrow">Optional withdrawal cap</T>
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                {caps.map((cap) => (
                  <Chip key={cap} testID={`cap-${cap}`} label={`${cap}%`} selected={e.optionalCapPercent === cap} onPress={() => setPrefs(cap, e.window)} />
                ))}
              </View>
              <T v="small">The effective cap is the lower of your optional cap and the {e.mandatoryCapPercent}% hard cap.</T>
              <T v="eyebrow">Earnings window</T>
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                {WINDOWS.map((window) => (
                  <Chip
                    key={window}
                    testID={`window-${window}`}
                    label={window === 'day' ? 'Day' : window === 'week' ? 'Week' : 'Month'}
                    selected={e.window === window}
                    onPress={() => setPrefs(e.optionalCapPercent, window)}
                  />
                ))}
              </View>
            </View>
            {todayShift ? (
              <Button
                testID="complete-shift"
                label="Punch out of shift"
                icon="check"
                loading={complete.isPending}
                onPress={() =>
                  complete.run(
                    { shiftId: todayShift.id },
                    {
                      onSuccess: (r) => toast(r.message),
                      onError: (err) => toast(errorMessage(err), 'bad'),
                    },
                  )
                }
              />
            ) : null}
            {e.previewEmpty ? (
              <Button
                testID="restore-shifts"
                variant="ghost"
                label="Show verified shifts"
                loading={prefs.isPending}
                onPress={() => setPrefs(e.optionalCapPercent, e.window)}
              />
            ) : (
              <Button
                testID="preview-empty-shifts"
                variant="ghost"
                label="Preview no punched shifts"
                loading={preview.isPending}
                onPress={() => preview.run({}, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })}
              />
            )}
            <Button
              testID="demo-rate-low"
              variant="ghost"
              label="Preview living-wage rate (£11/h)"
              loading={demoRate.isPending}
              onPress={() =>
                demoRate.run({ hourlyRate: 1100 }, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })
              }
            />
            <Button
              testID="demo-rate-high"
              variant="ghost"
              label="Preview higher rate (£13.50/h)"
              loading={demoRate.isPending}
              onPress={() =>
                demoRate.run({ hourlyRate: 1350 }, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })
              }
            />
            <Button testID="earned-draw" label="Draw Now" icon="arrowRight" onPress={() => router.push('/earned-draw')} disabled={e.availableNow < 500} />
            <Button variant="ghost" label="Change work connection" onPress={() => router.push('/link-work')} />
            <Button variant="ghost" label="Employer perk" onPress={() => router.push('/employers')} />
          </>
        ) : (
          <Empty
            icon="briefcase"
            title="Link work to get paid now"
            body="Connect demo payroll or a paycheck. Pay unlocks only after you punch in and out of a shift."
            action={<Button testID="link-work" label="Link Work" icon="briefcase" onPress={() => router.push('/link-work')} />}
          />
        )}
      </Glass>
      <Glass testID="take-out-learn">
        <T v="eyebrow">Learn</T>
        <T v="h3">{lessonById('caps').title}</T>
        <T v="small">{lessonById('caps').body}</T>
        <T v="small">{lessonById('fee').body}</T>
        <T v="small">{lessonById('punch').body}</T>
      </Glass>
      <T v="fine">Each draw costs 2%, capped at £2. This is not compounding interest. This prototype does not move real wages.</T>
    </Screen>
  )
}
