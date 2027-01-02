import type { EarningsWindow, StateDTO } from '@kalo/shared'
import { formatBps, spreadWorkerDraws } from '@kalo/shared'
import { useState } from 'react'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { useToast } from '@/components/chrome'
import { Header } from '@/components/Header'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Chip, Glass, KV, Row, Screen } from '@/components/ui'
import { errorMessage } from '@/lib/api'
import { earnedPayHours, gbp, maskable } from '@/lib/format'
import { useKaloMutation } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { tr, tx, useLanguage } from '@/i18n'

const WINDOWS: EarningsWindow[] = ['day', 'week', 'month']

export default function Portal() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('My money')} close />
      <WithState>{(s) => <Body s={s} />}</WithState>
    </View>
  )
}

function Body({ s }: { s: StateDTO }) {
  const C = useColors()
  const [window, setWindow] = useState<EarningsWindow>(s.earnedPay.window)
  const overview = s.earnedPay.windows.find((w) => w.window === window) ?? s.earnedPay.windows[0]
  const toast = useToast()
  const complete = useKaloMutation<{ shiftId: string }>('POST', '/v1/me/shifts/complete')
  const hide = s.settings.hideBalances
  const spread = spreadWorkerDraws(s.pot.myContribution || 0)

  return (
    <Screen testID="portal" padTop={false}>
      <Glass testID="portal-overview">
        <T v="eyebrow">{tr('Pay and limits')}</T>
        <T v="h3">{tr('Overview')}</T>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {WINDOWS.map((w) => (
            <Chip
              key={w}
              testID={`portal-window-${w}`}
              label={w === 'day' ? tr('Day') : w === 'week' ? tr('Week') : tr('Month')}
              selected={window === w}
              onPress={() => setWindow(w)}
            />
          ))}
        </View>
        {overview ? (
          <>
            <KV k={tr('Finished shifts')} v={String(overview.completedShifts)} />
            <KV k={tr('Hours worked')} v={earnedPayHours(overview.hoursHundredths)} />
            <KV k={tr('Pay from finished shifts')} v={gbp(overview.verifiedEarnings)} />
            <KV k={tr('Tips and bonuses wait for payday')} v={gbp(overview.excludedTips + overview.excludedBonuses)} />
            <KV k={tr('Your safety limit')} v={`${overview.mandatoryCapPercent}%`} />
            <KV k={tr('Your own lower limit')} v={`${overview.optionalCapPercent}%`} />
            <KV k={tr('You can take up to')} v={`${overview.capPercent}%`} />
            <KV k={tr('Taken so far')} v={gbp(overview.drawn)} />
            <KV k={tr('Ready to take now')} v={gbp(overview.available)} testID="portal-available" />
            <KV k={tr('Fees so far')} v={gbp(overview.fees)} />
            {overview.recommendFifty ? (
              <T v="small">{tr('We recommend keeping at least half of daily or weekly earnings, even though your safety limit is 75%.')}</T>
            ) : (
              <T v="small">{tr('Yearly pay is at or below the living-wage line, so your safety limit is 50%.')}</T>
            )}
          </>
        ) : (
          <T v="small">{tr('Link work to see pay from finished shifts.')}</T>
        )}
      </Glass>

      <Glass testID="portal-shifts">
        <T v="eyebrow">{tr('Finished shifts')}</T>
        <T v="h3">{tr('Shifts')}</T>
        {s.earnedPay.shifts.length === 0 ? <T v="small">{tr('No shifts yet. Link work to load the demo shifts.')}</T> : null}
        {s.earnedPay.shifts.map((shift) => (
          <View key={shift.id} style={{ gap: 4 }} testID={`shift-${shift.status}`}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="body">{tx(shift.label)}</T>
              <T v="small">{shift.status.replace('_', ' ')}</T>
            </Row>
            <T v="small">
              {shift.dateLabel} · {shift.startTime}–{shift.endTime} · {earnedPayHours(shift.hoursHundredths)} · {gbp(shift.hourlyRate)}/h
            </T>
            <T v="small">
              {shift.unlocked
                ? tr('Unlocked {{1}} base pay', { '1': gbp(shift.earnedAmount) })
                : shift.punchedIn
                  ? tr('Clocked in. Pay unlocks when you finish the shift.')
                  : tr('Locked until this shift is finished')}
            </T>
            {shift.tipsAmount + shift.bonusAmount > 0 ? (
              <T v="small">{tr('Tips and bonuses {{1}} arrive in the next regular paycheck.', { '1': gbp(shift.tipsAmount + shift.bonusAmount) })}</T>
            ) : null}
            {shift.status !== 'completed' && shift.dayIndex <= s.earnedPay.simDay ? (
              <Button
                small
                testID={shift.dayIndex === s.earnedPay.simDay ? 'portal-complete-shift' : `complete-${shift.id}`}
                label={tr('Finish shift')}
                loading={complete.isPending}
                onPress={() => complete.run({ shiftId: shift.id }, { onSuccess: (r) => toast(r.message), onError: (err) => toast(errorMessage(err), 'bad') })}
              />
            ) : null}
          </View>
        ))}
      </Glass>

      <Glass testID="portal-draws">
        <T v="eyebrow">{tr('Taken early and payday')}</T>
        <T v="h3">{tr('Early pay')}</T>
        {s.earnedPay.draws.length === 0 ? <T v="small">{tr('You haven’t taken any earned pay yet.')}</T> : null}
        {s.earnedPay.draws.map((draw) => (
          <View key={draw.id} style={{ gap: 2 }}>
            <KV k={draw.settled ? tr('Paid back on payday') : tr('Taken early')} v={gbp(draw.amount)} />
            <KV k={tr('Fee')} v={gbp(draw.fee)} />
            <T v="small">{draw.settled ? tr('Came off payday.') : tr('Coming off payday: {{1}}.', { '1': gbp(draw.amount + draw.fee) })}</T>
          </View>
        ))}
      </Glass>

      <Glass testID="portal-pot">
        <T v="eyebrow">{tr('Private Kalo Pot')}</T>
        <KV k={tr('You put in')} v={maskable(s.pot.myContribution, hide)} />
        <KV k={tr('Illustrative yearly target')} v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)}`} />
        <T v="small">{s.pot.myContribution > 0 ? spread.label : tr('Put in to see how it spreads across verified shifts.')}</T>
        <T v="small">
          {' '}
          {tr(
            'Aim to earn a small share of draw fees over {{1}}, as paychecks settle. While your money is in, Anytime Pay is 1% (max £1). Private pot — nobody sees names or employers. About {{2}}% of collected fees is an illustrative lender share. Kalo keeps',
            { '1': tx(s.pot.returnWindow), '2': s.pot.lenderFeeSharePercent },
          )}{' '}
          {tr('{{1}}%. Not guaranteed.', { '1': s.pot.kaloFeeSharePercent })}{' '}
        </T>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="alert" size={18} color={C.warn} />
          <T v="small" style={{ flex: 1 }}>
            {' '}
            {tr('Capital at risk. Kalo Capital is not authorised by the FCA. This demo uses test money only.')}{' '}
          </T>
        </Row>
      </Glass>
    </Screen>
  )
}
