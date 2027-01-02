import type { CapPercent, EarningsWindow, StateDTO } from '@kalo/shared'
import { allowedOptionalCaps, lessonById } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { FeeRate, WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Chip, Empty, Glass, KV, Screen } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { gbp, earnedPayHours } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { S } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

const WINDOWS: EarningsWindow[] = ['day', 'week', 'month']

export default function TakeOut() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Get paid now')} close />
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
        <T v="title">{tr('Anytime Pay')}</T>
        <T v="muted">{tr('Draw your own verified earned pay before payday. This is test money. Your current fee is shown below.')}</T>
      </View>
      <Glass testID="borrower-privacy">
        <T v="h3">{tr('Finish a shift. Take some of your pay.')}</T>
        <T v="muted" style={{ fontSize: 14 }}>
          {' '}
          {tr('Take some of the pay you already earned. The fee comes off payday. Not a payday loan. Lenders never see your name or employer.')}{' '}
        </T>
      </Glass>
      <Glass testID="earned-pay">
        <T v="eyebrow">{tr('Anytime Pay')}</T>
        <T v="h3">{tr('Ready to take now')}</T>
        {e.linked ? (
          <>
            <T v="display" style={{ fontSize: 32 }} testID="earned-available">
              {gbp(e.availableNow)}
            </T>
            <T v="small">{tr('This is your personal amount after caps. It is not the Kalo Pot total.')}</T>
            {e.unlockHint ? (
              <T v="small" testID="earned-unlock-hint">
                {tx(e.unlockHint)}
              </T>
            ) : null}
            <T v="small" testID="earned-punch-hint">
              {tx(e.punchHint)}
            </T>
            <KV k={tr('Finished shifts')} v={String(e.completedShifts)} testID="earned-completed-shifts" />
            <KV k={tr('Pay from finished shifts')} v={gbp(e.verifiedEarnings)} testID="earned-verified" />
            <KV k={tr('Tips and bonuses wait for payday')} v={gbp(e.excludedTips + e.excludedBonuses)} testID="earned-excluded" />
            <KV k={tr('Your safety limit')} v={`${e.mandatoryCapPercent}%`} testID="earned-mandatory-cap" />
            <KV k={tr('Your own lower limit')} v={`${e.optionalCapPercent}%`} testID="earned-optional-cap" />
            <KV k={tr('You can take up to')} v={`${e.capPercent}% · ${gbp(e.capAmount)}`} testID="earned-cap" />
            <KV k={tr('Already taken')} v={gbp(e.drawnInWindow)} testID="earned-drawn" />
            <KV k={tr('Hours worked')} v={earnedPayHours(e.windows.find((w) => w.window === e.window)?.hoursHundredths ?? 0)} />
            <KV k={tr('Yearly pay')} v={gbp(e.annualizedPay)} testID="earned-annualized" />
            <KV k={tr('Expected payday')} v={gbp(e.expectedPay)} />
            <KV k={tr('Comes off payday')} v={gbp(e.paydayDeduction)} />
            <KV k={tr('Left on payday')} v={gbp(e.paydayRemaining)} testID="earned-payday-remaining" />
            <T v="small" testID="earned-tier-copy">
              {e.belowLivingWage
                ? tr('Your yearly pay is {{1}}, at or below the {{2}} living-wage line. Your safety limit is 50%. You cannot go above 50%.', {
                    '1': gbp(e.annualizedPay),
                    '2': gbp(e.livingWageAnnual),
                  })
                : tr(
                    'Your yearly pay is {{1}}, above the {{2}} living-wage line. Your safety limit is 75%. We still recommend not taking more than 50% of daily or weekly earnings.',
                    { '1': gbp(e.annualizedPay), '2': gbp(e.livingWageAnnual) },
                  )}
            </T>
            {e.recommendFifty ? (
              <T v="small" testID="earned-recommend-fifty">
                {' '}
                {tr('Tip: keep at least half of daily or weekly earnings for payday. You can take up to 75%, but 50% is the safer default.')}{' '}
              </T>
            ) : null}
            <T v="small">
              {e.connectedJob
                ? tr('Connected to {{1}} · {{2}} pay. Anytime Pay only counts pay from finished shifts.', {
                    '1': e.connectedJob.employerName,
                    '2': tx(e.connectedJob.payCycleLabel),
                  })
                : tr('Linked via {{1}} (demo). Anytime Pay only counts pay from finished shifts.', { '1': tx(e.connectorLabel ?? '') })}
            </T>
            <View style={{ gap: S.sm }}>
              <T v="eyebrow">{tr('Your own lower limit')}</T>
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                {caps.map((cap) => (
                  <Chip key={cap} testID={`cap-${cap}`} label={`${cap}%`} selected={e.optionalCapPercent === cap} onPress={() => setPrefs(cap, e.window)} />
                ))}
              </View>
              <T v="small">{tr('You can take the lower of your own lower limit and your {{1}}% safety limit.', { '1': e.mandatoryCapPercent })}</T>
              <T v="eyebrow">{tr('Look at')}</T>
              <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
                {WINDOWS.map((window) => (
                  <Chip
                    key={window}
                    testID={`window-${window}`}
                    label={window === 'day' ? tr('Day') : window === 'week' ? tr('Week') : tr('Month')}
                    selected={e.window === window}
                    onPress={() => setPrefs(e.optionalCapPercent, window)}
                  />
                ))}
              </View>
            </View>
            {todayShift ? (
              <Button
                testID="complete-shift"
                label={tr('Finish today’s shift')}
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
                label={tr('Show finished shifts')}
                loading={prefs.isPending}
                onPress={() => setPrefs(e.optionalCapPercent, e.window)}
              />
            ) : (
              <Button
                testID="preview-empty-shifts"
                variant="ghost"
                label={tr('Preview no finished shifts')}
                loading={preview.isPending}
                onPress={() => preview.run({}, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })}
              />
            )}
            <Button
              testID="demo-rate-low"
              variant="ghost"
              label={tr('Preview living-wage rate (£11/h)')}
              loading={demoRate.isPending}
              onPress={() =>
                demoRate.run({ hourlyRate: 1100 }, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })
              }
            />
            <Button
              testID="demo-rate-high"
              variant="ghost"
              label={tr('Preview higher rate (£13.50/h)')}
              loading={demoRate.isPending}
              onPress={() =>
                demoRate.run({ hourlyRate: 1350 }, { onSuccess: (r) => toast(r.message, 'info'), onError: (err) => toast(errorMessage(err), 'bad') })
              }
            />
            <Button
              testID="earned-draw"
              label={tr('Take pay now')}
              icon="arrowRight"
              onPress={() => router.push('/earned-draw')}
              disabled={e.availableNow < 500}
            />
            <Button testID="take-out-connect-job" variant="ghost" label={tr('Connected Job')} onPress={() => router.push('/connect-job')} />
            <Button variant="ghost" label={tr('Workplace perk')} onPress={() => router.push('/employers')} />
          </>
        ) : (
          <Empty
            icon="briefcase"
            title={tr('Connect your job to get paid now')}
            body={tr('Use an employer invite code or work email. Pay unlocks only after you finish a shift.')}
            action={<Button testID="link-work" label={tr('Connect Your Job')} icon="briefcase" onPress={() => router.push('/connect-job')} />}
          />
        )}
      </Glass>
      <FeeRate e={e} />
      <Glass testID="take-out-learn">
        <T v="eyebrow">{tr('Learn')}</T>
        <T v="h3">{tx(lessonById('caps').title)}</T>
        <T v="small">{tx(lessonById('caps').body)}</T>
        <T v="small">{tx(lessonById('fee').body)}</T>
        <T v="small">{tx(lessonById('punch').body)}</T>
      </Glass>
      <T v="fine">{tr('Your current fee is shown above. It comes off payday. This demo does not move real wages.')}</T>
    </Screen>
  )
}
