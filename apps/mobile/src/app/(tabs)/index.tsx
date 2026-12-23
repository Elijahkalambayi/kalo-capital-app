import { formatBps, hasRole, lessonById } from '@kalo/shared'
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
        const roles = s.user.roles ?? []
        const lender = roles.length === 0 || hasRole(roles, 'lender')
        const borrower = roles.length === 0 || hasRole(roles, 'borrower')
        const credit = hasRole(roles, 'credit_builder')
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
              <T v="muted">Finish a shift and take some earned pay. Or put money in from £1 and aim to earn a small share of draw fees over 1–2 months.</T>
            </View>

            <View style={{ gap: S.sm }}>
              {borrower ? <Button testID="home-take-out" label="Take some earned pay" icon="arrowDown" onPress={() => router.push('/take-out')} /> : null}
              {lender ? <Button testID="home-put-in" label="Put in from £1" icon="plus" variant="ghost" onPress={() => router.push('/put-in')} /> : null}
              {credit ? <Button testID="home-credit" label="My Kalo score" variant="ghost" onPress={() => router.push('/credit')} /> : null}
              <Button testID="home-portal" label="My money" variant="ghost" onPress={() => router.push('/portal')} />
              {borrower ? <Button testID="home-employers" label="Workplace perk" variant="ghost" onPress={() => router.push('/employers')} /> : null}
            </View>

            <Glass testID="wallet-card">
              <T v="eyebrow">Wallet · test money</T>
              <T v="display" testID="wallet-balance" style={{ fontSize: 40, lineHeight: 46 }}>
                {maskable(s.balances.wallet, hide, s.currency)}
              </T>
              <T v="small">You put in {maskable(s.pot.myContribution, hide)}</T>
            </Glass>

            {borrower && s.earnedPay.linked ? (
              <Glass testID="home-earned">
                <T v="eyebrow">Anytime Pay · ready now</T>
                <T v="num">{gbp(s.earnedPay.availableNow)}</T>
                <T v="small">
                  You can take up to {s.earnedPay.capPercent}% of finished {s.earnedPay.window} shifts. Your safety limit is {s.earnedPay.mandatoryCapPercent}%.
                </T>
              </Glass>
            ) : borrower ? (
              <Glass testID="home-anytime-intro">
                <T v="eyebrow">Anytime Pay</T>
                <T v="h3">Finish a shift. Take some of your pay.</T>
                <T v="small">Standard fee is 2%, max £2. Regular use drops it to 1.5%. Money in the Kalo Pot drops it to 1%. It comes off payday.</T>
              </Glass>
            ) : null}

            {lender ? (
              <Glass testID="pot-live">
                <T v="eyebrow">Kalo Pot</T>
                <T v="h3">Your money in the private pot</T>
                <T v="num" testID="pot-available">
                  {maskable(s.pot.myContribution, hide)}
                </T>
                <KV k="Illustrative yearly target" v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)}`} testID="pot-target-range" />
                <T v="small">
                  Your money goes into Kalo’s private community pot. Aim to earn a small share of draw fees over {s.pot.returnWindow}, as paychecks settle.
                  While your money is in, Anytime Pay is 1% (max £1).
                </T>
                <T v="fine">
                  Private pot — nobody sees names or employers. Illustrative {s.pot.lenderFeeSharePercent}% lender share. Not guaranteed. Capital at risk.
                </T>
              </Glass>
            ) : null}

            <Glass testID="home-learn-tip">
              <T v="eyebrow">Learn</T>
              <T v="h3">{lessonById('caps').title}</T>
              <T v="small">{lessonById('caps').body}</T>
            </Glass>

            <Row gap={S.sm} style={{ alignItems: 'flex-start' }}>
              <Icon name="shield" size={18} color={C.accentHi} />
              <T v="small" style={{ flex: 1 }}>
                Private pot — nobody sees names or employers. This demo uses test money only.
              </T>
            </Row>
          </Screen>
        )
      }}
    </WithState>
  )
}
