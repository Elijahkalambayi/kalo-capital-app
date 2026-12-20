import { formatBps } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Logo } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Glass, KV, Row, Screen } from '@/components/ui'
import { gbp, maskable } from '@/lib/format'
import { C, S } from '@/theme/tokens'

export default function Home() {
  return (
    <WithState>
      {(s, refetch, refreshing) => {
        const hide = s.settings.hideBalances
        return (
          <Screen testID="home" onRefresh={refetch} refreshing={refreshing}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Logo height={24} />
              <T v="small" testID="home-month">
                {s.sim.label}
              </T>
            </Row>
            <View style={{ gap: 4 }}>
              <T v="muted">Good to see you,</T>
              <T v="title" testID="home-greeting">
                {s.user.name}
              </T>
              <T v="muted">Anytime Pay, funded by a blindfolded community pot.</T>
            </View>

            <Glass testID="wallet-card">
              <T v="eyebrow">Wallet · test money</T>
              <T v="display" testID="wallet-balance" style={{ fontSize: 40, lineHeight: 46 }}>
                {maskable(s.balances.wallet, hide, s.currency)}
              </T>
              <T v="small">In the pot {maskable(s.balances.invested, hide)}</T>
            </Glass>

            <Glass testID="pot-live">
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="eyebrow">Live Kalo Pot</T>
                <T v="small">{s.pot.instantMatch ? 'Instant' : 'Limited'}</T>
              </Row>
              <T v="num" testID="pot-available">
                {maskable(s.pot.availableLiquidity, hide)}
              </T>
              <KV k="Utilisation" v={`${(s.pot.utilisationBps / 100).toFixed(1)}%`} testID="pot-utilisation" />
              <KV k="Target return" v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)} a year`} testID="pot-target-range" />
              <T v="fine">Estimated, funded by flat access fees. Not guaranteed. Capital at risk.</T>
            </Glass>

            <View style={{ gap: S.sm }}>
              <Button testID="home-put-in" label="Put In" icon="plus" onPress={() => router.push('/put-in')} />
              <Button testID="home-take-out" label="Take Out" icon="arrowDown" variant="ghost" onPress={() => router.push('/take-out')} />
              <Button testID="home-portal" label="Financial Portal" variant="ghost" onPress={() => router.push('/portal')} />
            </View>

            {s.earnedPay.linked ? (
              <Glass testID="home-earned">
                <T v="eyebrow">Available to Draw Now</T>
                <T v="num">{gbp(s.earnedPay.availableNow)}</T>
                <T v="small">
                  {s.earnedPay.capPercent}% of completed {s.earnedPay.window} shifts. Pay unlocks only after a shift is completed.
                </T>
              </Glass>
            ) : null}

            <Row gap={S.sm} style={{ alignItems: 'flex-start' }}>
              <Icon name="shield" size={18} color={C.accentHi} />
              <T v="small" style={{ flex: 1 }}>
                Lenders never see worker names or employers. Kalo uses identity only for verification.
              </T>
            </Row>
          </Screen>
        )
      }}
    </WithState>
  )
}
