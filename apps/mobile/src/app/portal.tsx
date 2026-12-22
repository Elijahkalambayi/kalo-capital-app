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
import { C, S } from '@/theme/tokens'

const WINDOWS: EarningsWindow[] = ['day', 'week', 'month']

export default function Portal() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Financial Portal" close />
      <WithState>{(s) => <Body s={s} />}</WithState>
    </View>
  )
}

function Body({ s }: { s: StateDTO }) {
  const [window, setWindow] = useState<EarningsWindow>(s.earnedPay.window)
  const overview = s.earnedPay.windows.find((w) => w.window === window) ?? s.earnedPay.windows[0]
  const toast = useToast()
  const complete = useKaloMutation<{ shiftId: string }>('POST', '/v1/me/shifts/complete')
  const hide = s.settings.hideBalances
  const spread = spreadWorkerDraws(s.pot.myContribution || 0)

  return (
    <Screen testID="portal" padTop={false}>
      <Glass testID="portal-overview">
        <T v="eyebrow">Earnings and cap</T>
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
            <KV k="Punched shifts" v={String(overview.completedShifts)} />
            <KV k="Verified hours" v={earnedPayHours(overview.hoursHundredths)} />
            <KV k="Verified base earnings" v={gbp(overview.verifiedEarnings)} />
            <KV k="Tips and bonuses held for payday" v={gbp(overview.excludedTips + overview.excludedBonuses)} />
            <KV k="Hard cap" v={`${overview.mandatoryCapPercent}%`} />
            <KV k="Optional cap" v={`${overview.optionalCapPercent}%`} />
            <KV k="Effective cap" v={`${overview.capPercent}%`} />
            <KV k="Withdrawn so far" v={gbp(overview.drawn)} />
            <KV k="Remaining available" v={gbp(overview.available)} testID="portal-available" />
            <KV k="Capped draw fees" v={gbp(overview.fees)} />
            {overview.recommendFifty ? (
              <T v="small">We recommend keeping at least half of daily or weekly earnings, even though the hard cap is 75%.</T>
            ) : (
              <T v="small">Annual pay is at or below the living-wage line, so the hard cap is 50%.</T>
            )}
          </>
        ) : (
          <T v="small">Link work to see verified earnings.</T>
        )}
      </Glass>

      <Glass testID="portal-shifts">
        <T v="eyebrow">Verified shift ledger</T>
        <T v="h3">Shifts</T>
        {s.earnedPay.shifts.length === 0 ? <T v="small">No shifts yet. Link work to load the demo roster.</T> : null}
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
                  ? 'Punched in. Pay unlocks after punch-out.'
                  : 'Locked until this shift is punched in and out'}
            </T>
            {shift.tipsAmount + shift.bonusAmount > 0 ? (
              <T v="small">Tips and bonuses {gbp(shift.tipsAmount + shift.bonusAmount)} arrive in the next regular paycheck.</T>
            ) : null}
            {shift.status !== 'completed' && shift.dayIndex <= s.earnedPay.simDay ? (
              <Button
                small
                testID={shift.dayIndex === s.earnedPay.simDay ? 'portal-complete-shift' : `complete-${shift.id}`}
                label="Complete shift"
                loading={complete.isPending}
                onPress={() => complete.run({ shiftId: shift.id }, { onSuccess: (r) => toast(r.message), onError: (err) => toast(errorMessage(err), 'bad') })}
              />
            ) : null}
          </View>
        ))}
      </Glass>

      <Glass testID="portal-draws">
        <T v="eyebrow">Draw and payday ledger</T>
        <T v="h3">Draws</T>
        {s.earnedPay.draws.length === 0 ? <T v="small">No earned-pay draws yet.</T> : null}
        {s.earnedPay.draws.map((draw) => (
          <View key={draw.id} style={{ gap: 2 }}>
            <KV k={draw.settled ? 'Settled draw' : 'Instant draw'} v={gbp(draw.amount)} />
            <KV k="Capped fee" v={gbp(draw.fee)} />
            <T v="small">{draw.settled ? 'Deducted on payday.' : `Upcoming payday deduction ${gbp(draw.amount + draw.fee)}.`}</T>
          </View>
        ))}
      </Glass>

      <Glass testID="portal-pot">
        <T v="eyebrow">Blindfolded Kalo Pot</T>
        <KV k="Your deposit" v={maskable(s.pot.myContribution, hide)} />
        <KV k="Available liquidity" v={maskable(s.pot.availableLiquidity, hide)} />
        <KV k="Utilisation" v={`${(s.pot.utilisationBps / 100).toFixed(1)}%`} />
        <KV k="Estimated target return" v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)} a year`} />
        <T v="small">{s.pot.myContribution > 0 ? spread.label : 'Put in to see an anonymised spread across verified worker draws.'}</T>
        <T v="small">
          No worker names or employers are shown. About {s.pot.lenderFeeSharePercent}% of collected fees is an illustrative lender share over{' '}
          {s.pot.returnWindow}. Kalo keeps {s.pot.kaloFeeSharePercent}%. Returns are not guaranteed.
        </T>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="alert" size={18} color={C.warn} />
          <T v="small" style={{ flex: 1 }}>
            Capital at risk. Kalo Capital is not authorised by the FCA.
          </T>
        </Row>
      </Glass>
    </Screen>
  )
}
