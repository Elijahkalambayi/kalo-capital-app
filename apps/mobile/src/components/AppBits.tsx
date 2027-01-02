import type { ActivityDTO, ActivityKind, EarnedPayDTO, StateDTO } from '@kalo/shared'
import { signedGbp } from '@/lib/format'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useToast } from '@/components/chrome'
import { errorMessage } from '@/lib/api'
import { gbp } from '@/lib/format'
import { useAppState, useKaloMutation } from '@/lib/queries'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { Icon, type IconName } from './Icon'
import { T } from './Text'
import { Button, ErrorState, Glass, LoadingScreen, Row } from './ui'
import { tr, tx, txMonth } from '@/i18n'

/** Current Anytime Pay fee, including the regular-user and Kalo Pot discounts. */
export function FeeRate({ e }: { e: Pick<EarnedPayDTO, 'feeLabel' | 'feeRule' | 'feeNudge'> }) {
  return (
    <Glass testID="earned-fee-rate">
      <T v="eyebrow">{tr('Your Anytime Pay fee')}</T>
      <T v="h3" testID="earned-fee-label">
        {tx(e.feeLabel)}
      </T>
      <T v="small">{tx(e.feeRule)}</T>
      {e.feeNudge ? (
        <T v="small" testID="earned-fee-nudge">
          {tx(e.feeNudge)}
        </T>
      ) : null}
    </Glass>
  )
}

/** Renders loading / error / data for the account state, with cached data shown while refetching. */
export function WithState({ children }: { children: (s: StateDTO, refetch: () => void, refreshing: boolean) => ReactNode }) {
  const q = useAppState()
  if (q.data) return <>{children(q.data, () => void q.refetch(), q.isRefetching)}</>
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  return <LoadingScreen />
}

const ICON: Record<ActivityKind, IconName> = {
  welcome: 'sparkle',
  deposit: 'arrowDown',
  withdraw: 'arrowUpRight',
  withdraw_returned: 'repeat',
  invest: 'seed',
  pot_topup: 'wallet',
  return: 'chart',
  late: 'clock',
  credit_approved: 'check',
  credit_declined: 'info',
  credit_draw: 'credit',
  credit_repay: 'check',
  credit_missed: 'alert',
  work_linked: 'briefcase',
  earned_draw: 'pound',
  payday: 'calendar',
  month: 'calendar',
  identity: 'passport',
  marketplace_payin: 'chart',
  reset: 'repeat',
}

export function ActivityRow({ a, hide }: { a: ActivityDTO; hide?: boolean }) {
  const C = useColors()
  const tone = a.kind === 'late' || a.kind === 'credit_missed' ? C.warn : a.amount && a.amount > 0 ? C.accentHi : C.onDark
  return (
    <Row style={{ minHeight: 52, alignItems: 'center' }} gap={S.md}>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: C.overlay,
          borderWidth: 1,
          borderColor: C.line,
        }}
      >
        <Icon name={ICON[a.kind] ?? 'info'} size={17} color={C.onDark2} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <T v="body" style={{ fontSize: 15, color: C.onDark }} numberOfLines={1}>
          {tx(a.title)}
        </T>
        <T v="small" numberOfLines={3}>
          {[a.detail ? tx(a.detail) : null, a.monthLabel ? txMonth(a.monthLabel) : null].filter(Boolean).join(' · ')}
        </T>
      </View>
      {a.amount !== null && a.amount !== 0 ? (
        <T v="num" style={{ fontSize: 15, color: tone }}>
          {hide ? '•••' : signedGbp(a.amount, a.currency)}
        </T>
      ) : null}
    </Row>
  )
}

/**
 * Time travel for the demo: the server closes out the month (repayments in,
 * instalments due, score recalculated) and returns the new state.
 */
export function AdvanceMonth({ s, compact }: { s: StateDTO; compact?: boolean }) {
  const toast = useToast()
  const m = useKaloMutation<
    Record<string, never>,
    { label: string; repaymentsReceived: number; instalmentsMissed: number; instalmentsAutopaid: number; score: number; scoreChange: number }
  >('POST', '/v1/me/simulation/advance-month')
  const go = () =>
    m.run(
      {},
      {
        onSuccess: (r) => {
          const x = r.result
          const parts = [tr('Now {{1}}.', { '1': x.label })]
          if (x.repaymentsReceived > 0) parts.push(tr('{{1}} repaid to you.', { '1': gbp(x.repaymentsReceived) }))
          if (x.instalmentsAutopaid > 0) parts.push(tr('Instalment paid by autopay.'))
          if (x.instalmentsMissed > 0) parts.push(tr('An instalment was missed.'))
          if (x.repaymentsReceived > 0) parts.push(tr('Estimated return, not guaranteed.'))
          toast(parts.join(' '), x.instalmentsMissed > 0 ? 'bad' : 'good')
        },
        onError: (e) => toast(errorMessage(e), 'bad'),
      },
    )
  if (compact) return <Button testID="advance-month" small variant="ghost" icon="forward" label={tr('Advance a month')} loading={m.isPending} onPress={go} />
  return (
    <Glass testID="sim-card">
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ gap: 2, flex: 1 }}>
          <T v="eyebrow">{tr('Simulated time')}</T>
          <T v="h3" testID="sim-month">
            {txMonth(s.sim.label)}
          </T>
          <T v="small">
            {tr('Skip ahead to payday, when early pay comes off and any pot share arrives. Returns are not guaranteed. This is test money only.')}
          </T>
        </View>
      </Row>
      <Button testID="advance-month" variant="ghost" icon="forward" label={tr('Advance a month')} loading={m.isPending} onPress={go} />
    </Glass>
  )
}
