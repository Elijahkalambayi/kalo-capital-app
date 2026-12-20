import type { CapPercent, EarningsWindow, StateDTO } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Chip, Glass, KV, Screen } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { gbp, earnedPayHours } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'

const CAPS: CapPercent[] = [25, 50, 75]
const WINDOWS: EarningsWindow[] = ['day', 'week', 'month']

export default function TakeOut() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Take Out" close />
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
  const todayShift = e.shifts.find((sh) => sh.dayIndex === e.simDay && sh.status !== 'completed')

  const setPrefs = (capPercent: CapPercent, window: EarningsWindow) => prefs.run({ capPercent, window }, { onError: (err) => toast(errorMessage(err), 'bad') })

  return (
    <Screen testID="take-out" padTop={false}>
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
            {e.unlockHint ? (
              <T v="small" testID="earned-unlock-hint">
                {e.unlockHint}
              </T>
            ) : null}
            <KV k="Completed shifts in window" v={String(e.completedShifts)} testID="earned-completed-shifts" />
            <KV k="Verified earnings" v={gbp(e.verifiedEarnings)} testID="earned-verified" />
            <KV k="Active cap" v={`${e.capPercent}% · ${gbp(e.capAmount)}`} testID="earned-cap" />
            <KV k="Already drawn" v={gbp(e.drawnInWindow)} testID="earned-drawn" />
            <KV k="Verified hours" v={earnedPayHours(e.windows.find((w) => w.window === e.window)?.hoursHundredths ?? 0)} />
            <KV k="Expected paycheck" v={gbp(e.expectedPay)} />
            <KV k="Payday deduction" v={gbp(e.paydayDeduction)} />
            <KV k="Remaining payday payout" v={gbp(e.paydayRemaining)} testID="earned-payday-remaining" />
            <T v="small">Linked via {e.connectorLabel} (simulated). Pay comes only from completed shifts.</T>
            <View style={{ gap: S.sm }}>
              <T v="eyebrow">Withdrawal cap</T>
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                {CAPS.map((cap) => (
                  <Chip key={cap} testID={`cap-${cap}`} label={`${cap}%`} selected={e.capPercent === cap} onPress={() => setPrefs(cap, e.window)} />
                ))}
              </View>
              <T v="eyebrow">Earnings window</T>
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                {WINDOWS.map((window) => (
                  <Chip
                    key={window}
                    testID={`window-${window}`}
                    label={window === 'day' ? 'Day' : window === 'week' ? 'Week' : 'Month'}
                    selected={e.window === window}
                    onPress={() => setPrefs(e.capPercent, window)}
                  />
                ))}
              </View>
            </View>
            {todayShift ? (
              <Button
                testID="complete-shift"
                label="Complete shift"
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
                onPress={() => setPrefs(e.capPercent, e.window)}
              />
            ) : (
              <Button
                testID="preview-empty-shifts"
                variant="ghost"
                label="Preview no completed shifts"
                loading={preview.isPending}
                onPress={() => preview.run({}, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })}
              />
            )}
            <Button testID="earned-draw" label="Draw Now" icon="arrowRight" onPress={() => router.push('/earned-draw')} disabled={e.availableNow < 500} />
            <Button variant="ghost" label="Change work connection" onPress={() => router.push('/link-work')} />
          </>
        ) : (
          <>
            <T v="muted" style={{ fontSize: 14 }}>
              Link payroll or your paycheck in this demo. Pay unlocks only after a completed shift.
            </T>
            <Button testID="link-work" label="Link Work" icon="briefcase" onPress={() => router.push('/link-work')} />
          </>
        )}
      </Glass>
      <T v="fine">Flat access fee £2–£3 per draw, not interest. This prototype does not move real wages.</T>
    </Screen>
  )
}
