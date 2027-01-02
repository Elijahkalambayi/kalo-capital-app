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

const WINDOWS: EarningsWindow[] = ['day', 'week', 'month']

export default function Portal() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="My money" close />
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
        <T v="eyebrow">Pay and limits</T>
        <T v="h3">Overview</T>
        <View style={{ flexDirection: 'row', gap: S.sm, flexWrap: 'wrap' }}>
          {WINDOWS.map((w) => (
            <Chip
              key={w}
              testID={`portal-window-${w}`}
              label={w === 'day' ? 'Day' : w === 'week' ? 'Week' : 'Month'}
              selected={window === w}
              onPress={() => setWindow(w)}
            />
          ))}
        </View>
        {overview ? (
          <>
            <KV k="Finished shifts" v={String(overview.completedShifts)} />
            <KV k="Hours worked" v={earnedPayHours(overview.hoursHundredths)} />
            <KV k="Pay from finished shifts" v={gbp(overview.verifiedEarnings)} />
            <KV k="Tips and bonuses wait for payday" v={gbp(overview.excludedTips + overview.excludedBonuses)} />
            <KV k="Your safety limit" v={`${overview.mandatoryCapPercent}%`} />
            <KV k="Your own lower limit" v={`${overview.optionalCapPercent}%`} />
            <KV k="You can take up to" v={`${overview.capPercent}%`} />
            <KV k="Taken so far" v={gbp(overview.drawn)} />
            <KV k="Ready to take now" v={gbp(overview.available)} testID="portal-available" />
            <KV k="Fees so far" v={gbp(overview.fees)} />
            {overview.recommendFifty ? (
              <T v="small">We recommend keeping at least half of daily or weekly earnings, even though your safety limit is 75%.</T>
            ) : (
              <T v="small">Yearly pay is at or below the living-wage line, so your safety limit is 50%.</T>
            )}
          </>
        ) : (
          <T v="small">Link work to see pay from finished shifts.</T>
        )}
      </Glass>

      <Glass testID="portal-shifts">
        <T v="eyebrow">Finished shifts</T>
        <T v="h3">Shifts</T>
        {s.earnedPay.shifts.length === 0 ? <T v="small">No shifts yet. Link work to load the demo shifts.</T> : null}
        {s.earnedPay.shifts.map((shift) => (
          <View key={shift.id} style={{ gap: 4 }} testID={`shift-${shift.status}`}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="body">{shift.label}</T>
              <T v="small">{shift.status.replace('_', ' ')}</T>
            </Row>
            <T v="small">
              {shift.dateLabel} · {shift.startTime}–{shift.endTime} · {earnedPayHours(shift.hoursHundredths)} · {gbp(shift.hourlyRate)}/h
            </T>
            <T v="small">
              {shift.unlocked
                ? `Unlocked ${gbp(shift.earnedAmount)} base pay`
                : shift.punchedIn
                  ? 'Clocked in. Pay unlocks when you finish the shift.'
                  : 'Locked until this shift is finished'}
            </T>
            {shift.tipsAmount + shift.bonusAmount > 0 ? (
              <T v="small">Tips and bonuses {gbp(shift.tipsAmount + shift.bonusAmount)} arrive in the next regular paycheck.</T>
            ) : null}
            {shift.status !== 'completed' && shift.dayIndex <= s.earnedPay.simDay ? (
              <Button
                small
                testID={shift.dayIndex === s.earnedPay.simDay ? 'portal-complete-shift' : `complete-${shift.id}`}
                label="Finish shift"
                loading={complete.isPending}
                onPress={() => complete.run({ shiftId: shift.id }, { onSuccess: (r) => toast(r.message), onError: (err) => toast(errorMessage(err), 'bad') })}
              />
            ) : null}
          </View>
        ))}
      </Glass>

      <Glass testID="portal-draws">
        <T v="eyebrow">Taken early and payday</T>
        <T v="h3">Early pay</T>
        {s.earnedPay.draws.length === 0 ? <T v="small">You haven’t taken any earned pay yet.</T> : null}
        {s.earnedPay.draws.map((draw) => (
          <View key={draw.id} style={{ gap: 2 }}>
            <KV k={draw.settled ? 'Paid back on payday' : 'Taken early'} v={gbp(draw.amount)} />
            <KV k="Fee" v={gbp(draw.fee)} />
            <T v="small">{draw.settled ? 'Came off payday.' : `Coming off payday: ${gbp(draw.amount + draw.fee)}.`}</T>
          </View>
        ))}
      </Glass>

      <Glass testID="portal-pot">
        <T v="eyebrow">Private Kalo Pot</T>
        <KV k="You put in" v={maskable(s.pot.myContribution, hide)} />
        <KV k="Illustrative yearly target" v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)}`} />
        <T v="small">{s.pot.myContribution > 0 ? spread.label : 'Put in to see how it spreads across verified shifts.'}</T>
        <T v="small">
          Aim to earn a small share of draw fees over {s.pot.returnWindow}, as paychecks settle. While your money is in, Anytime Pay is 1% (max £1). Private pot
          — nobody sees names or employers. About {s.pot.lenderFeeSharePercent}% of collected fees is an illustrative lender share. Kalo keeps{' '}
          {s.pot.kaloFeeSharePercent}%. Not guaranteed.
        </T>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="alert" size={18} color={C.warn} />
          <T v="small" style={{ flex: 1 }}>
            Capital at risk. Kalo Capital is not authorised by the FCA. This demo uses test money only.
          </T>
        </Row>
      </Glass>
    </Screen>
  )
}
