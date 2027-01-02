import { formatBps, hasRole, lessonById } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { ActivityRow, WithState } from '@/components/AppBits'
import { Logo } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { ThemeToggle } from '@/components/ThemeToggle'
import { ActionTile, Button, Divider, Empty, Glass, KV, Row, Screen } from '@/components/ui'
import { gbp, maskable } from '@/lib/format'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'
import { FamilyEntry } from '@/family/FamilyEntry'

export default function Home() {
  const C = useColors()
  return (
    <WithState>
      {(s, refetch, refreshing) => {
        const hide = s.settings.hideBalances
        const roles = s.user.roles ?? []
        const lender = roles.length === 0 || hasRole(roles, 'lender')
        const borrower = roles.length === 0 || hasRole(roles, 'borrower')
        const credit = hasRole(roles, 'credit_builder')
        const recent = s.recentActivity.slice(0, 5)
        const nextInstalment = s.credit.activeDrawdown?.next ?? null
        return (
          <Screen testID="home" onRefresh={refetch} refreshing={refreshing}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Logo height={24} />
              <Row gap={S.xs}>
                <T v="small" testID="home-month">
                  {s.sim.label}
                </T>
                <ThemeToggle testID="theme-toggle-home" />
              </Row>
            </Row>
            <View style={{ gap: 4 }}>
              <T v="muted">Good to see you,</T>
              <T v="title" testID="home-greeting">
                {s.user.name}
              </T>
              <T v="muted">Finish a shift and take some earned pay. Or put money in from £1 and aim to earn a small share of draw fees over 1–2 months.</T>
            </View>

            <Glass testID="wallet-card">
              <T v="eyebrow">Available · test money</T>
              <T v="display" testID="wallet-balance" style={{ fontSize: 42, lineHeight: 48 }}>
                {maskable(s.balances.wallet, hide, s.currency)}
              </T>
              <T v="small">This is your wallet balance. It is simulated money for the prototype.</T>
              <Row gap={S.lg} style={{ marginTop: S.xs }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="fine">You put in</T>
                  <T v="num">{maskable(s.pot.myContribution, hide)}</T>
                </View>
                {borrower ? (
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="fine">Ready to draw</T>
                    <T v="num">{s.earnedPay.linked ? gbp(s.earnedPay.availableNow) : 'Connect job'}</T>
                  </View>
                ) : null}
              </Row>
            </Glass>

            <FamilyEntry />

            <View style={{ gap: S.sm }}>
              <T v="eyebrow">Move money</T>
              <Row gap={S.sm}>
                {borrower ? <ActionTile testID="home-take-out" label="Get paid now" icon="pound" onPress={() => router.push('/take-out')} /> : null}
                <ActionTile testID="home-add-money" label="Add money" icon="plus" onPress={() => router.push('/deposit')} />
              </Row>
              <Row gap={S.sm}>
                <ActionTile testID="home-wallet-withdraw" label="Withdraw" icon="arrowUpRight" onPress={() => router.push('/withdraw')} />
                {lender ? <ActionTile testID="home-put-in" label="Put in pot" icon="wallet" onPress={() => router.push('/put-in')} /> : null}
              </Row>
              <T v="small">Get paid now uses Anytime Pay. Withdraw moves wallet test money. Putting in uses your wallet, from £1.</T>
            </View>

            {borrower ? (
              <Glass testID="home-earned">
                <T v="eyebrow">Anytime Pay</T>
                <T v="h3">Available to draw now</T>
                {s.earnedPay.linked ? (
                  <>
                    <T v="display" style={{ fontSize: 32, lineHeight: 36 }}>
                      {gbp(s.earnedPay.availableNow)}
                    </T>
                    <T v="small">This is your own earned pay, after your {s.earnedPay.capPercent}% cap. It is not the Kalo Pot total.</T>
                    {s.earnedPay.unlockHint ? <T v="small">{s.earnedPay.unlockHint}</T> : null}
                    <T v="small">{s.earnedPay.feeLabel}</T>
                    {s.earnedPay.connectedJob ? <T v="small">Connected to {s.earnedPay.connectedJob.employerName}.</T> : null}
                  </>
                ) : (
                  <>
                    <T v="h3">Finish a shift. Take some of your pay.</T>
                    <T v="small">Standard fee is 2%, max £2. Regular use drops it to 1.5%. Money in the Kalo Pot drops it to 1%. It comes off payday.</T>
                    <Button small label="Connect Your Job" onPress={() => router.push('/connect-job')} />
                  </>
                )}
              </Glass>
            ) : null}

            {lender ? (
              <Glass testID="pot-live">
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="eyebrow">Your Kalo Pot</T>
                  <T v="small">{s.pot.myMix === 'earned_core' ? 'Earned-Wage Core' : 'Balanced'}</T>
                </Row>
                <T v="h3">Your money in the private pot</T>
                <T v="num" testID="pot-mine">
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

            <Glass testID="home-upcoming">
              <T v="eyebrow">Coming up</T>
              <T v="h3">Payday and repayments</T>
              {borrower && s.earnedPay.linked ? (
                <>
                  <KV k="Expected paycheck" v={gbp(s.earnedPay.expectedPay)} />
                  <KV k="Payday deduction" v={gbp(s.earnedPay.paydayDeduction)} />
                  <KV k="Left on payday" v={gbp(s.earnedPay.paydayRemaining)} />
                  <T v="small">Draws come off this simulated paycheck. Tips and bonuses stay until payday.</T>
                </>
              ) : borrower ? (
                <T v="small">Connect your job to see payday amounts from your verified shifts.</T>
              ) : null}
              {nextInstalment ? (
                <KV k={`Credit due ${nextInstalment.dueLabel}`} v={gbp(nextInstalment.amount)} />
              ) : credit ? (
                <T v="small">No credit repayment is due right now.</T>
              ) : null}
              {!borrower && !nextInstalment ? <T v="small">Nothing is due. Put in or check Learn if you want a recap.</T> : null}
            </Glass>

            <Glass testID="home-activity">
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="h3">Recent activity</T>
                <Button small variant="ghost" label="See all" onPress={() => router.push('/activity')} />
              </Row>
              {recent.length === 0 ? (
                <Empty icon="clock" title="No activity yet" body="Put-ins, draws, deposits and payday will show here." />
              ) : (
                recent.map((a, i) => (
                  <View key={a.id} style={{ gap: S.md }}>
                    {i > 0 ? <Divider /> : null}
                    <ActivityRow a={a} hide={hide} />
                  </View>
                ))
              )}
            </Glass>

            <View style={{ gap: S.sm }}>
              {borrower ? (
                <Button
                  testID="home-connect-job"
                  label={s.earnedPay.connectedJob ? 'Connected Job' : 'Connect Your Job'}
                  variant="ghost"
                  onPress={() => router.push('/connect-job')}
                />
              ) : null}
              {credit ? <Button testID="home-credit" label="Credit-builder" variant="ghost" onPress={() => router.push('/credit')} /> : null}
              <Button testID="home-portal" label="Financial Portal" variant="ghost" onPress={() => router.push('/portal')} />
              <Button testID="home-marketplace" label="Grow & Protect" variant="ghost" onPress={() => router.push('/marketplace')} />
              {borrower ? <Button testID="home-employers" label="Employer perk" variant="ghost" onPress={() => router.push('/employers')} /> : null}
            </View>

            <Glass testID="home-learn-tip">
              <T v="eyebrow">Learn</T>
              <T v="h3">{lessonById('caps').title}</T>
              <T v="small">{lessonById('caps').body}</T>
            </Glass>

            <Row gap={S.sm} style={{ alignItems: 'flex-start' }}>
              <Icon name="shield" size={18} color={C.accentHi} />
              <T v="small" style={{ flex: 1 }}>
                Lenders never see worker names or employers. Kalo uses identity only for verification. Capital at risk. Prototype, test money only.
              </T>
            </Row>
          </Screen>
        )
      }}
    </WithState>
  )
}
