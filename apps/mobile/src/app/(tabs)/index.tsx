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
import { tr, tx, txMonth, useLanguage } from '@/i18n'

export default function Home() {
  useLanguage()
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
                  {txMonth(s.sim.label)}
                </T>
                <ThemeToggle testID="theme-toggle-home" />
              </Row>
            </Row>
            <View style={{ gap: 4 }}>
              <T v="muted">{tr('Good to see you,')}</T>
              <T v="title" testID="home-greeting">
                {s.user.name}
              </T>
              <T v="muted">
                {tr('Finish a shift and take some earned pay. Or put money in from £1 and aim to earn a small share of draw fees over 1–2 months.')}
              </T>
            </View>

            <Glass testID="wallet-card">
              <T v="eyebrow">{tr('Available · test money')}</T>
              <T v="display" testID="wallet-balance" style={{ fontSize: 42, lineHeight: 48 }}>
                {maskable(s.balances.wallet, hide, s.currency)}
              </T>
              <T v="small">{tr('This is your wallet balance. It is simulated money for the prototype.')}</T>
              <Row gap={S.lg} style={{ marginTop: S.xs }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="fine">{tr('You put in')}</T>
                  <T v="num">{maskable(s.pot.myContribution, hide)}</T>
                </View>
                {borrower ? (
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="fine">{tr('Ready to draw')}</T>
                    <T v="num">{s.earnedPay.linked ? gbp(s.earnedPay.availableNow) : tr('Connect job')}</T>
                  </View>
                ) : null}
              </Row>
            </Glass>

            <View style={{ gap: S.sm }}>
              <T v="eyebrow">{tr('Move money')}</T>
              <Row gap={S.sm}>
                {borrower ? <ActionTile testID="home-take-out" label={tr('Get paid now')} icon="pound" onPress={() => router.push('/take-out')} /> : null}
                <ActionTile testID="home-add-money" label={tr('Add money')} icon="plus" onPress={() => router.push('/deposit')} />
              </Row>
              <Row gap={S.sm}>
                <ActionTile testID="home-wallet-withdraw" label={tr('Withdraw')} icon="arrowUpRight" onPress={() => router.push('/withdraw')} />
                {lender ? <ActionTile testID="home-put-in" label={tr('Put in pot')} icon="wallet" onPress={() => router.push('/put-in')} /> : null}
              </Row>
              <T v="small">{tr('Get paid now uses Anytime Pay. Withdraw moves wallet test money. Putting in uses your wallet, from £1.')}</T>
            </View>

            {borrower ? (
              <Glass testID="home-earned">
                <T v="eyebrow">{tr('Anytime Pay')}</T>
                <T v="h3">{tr('Available to draw now')}</T>
                {s.earnedPay.linked ? (
                  <>
                    <T v="display" style={{ fontSize: 32, lineHeight: 36 }}>
                      {gbp(s.earnedPay.availableNow)}
                    </T>
                    <T v="small">{tr('This is your own earned pay, after your {{1}}% cap. It is not the Kalo Pot total.', { '1': s.earnedPay.capPercent })}</T>
                    {s.earnedPay.unlockHint ? <T v="small">{tx(s.earnedPay.unlockHint)}</T> : null}
                    <T v="small">{tx(s.earnedPay.feeLabel)}</T>
                    {s.earnedPay.connectedJob ? (
                      <T v="small">
                        {tr('Connected to')} {s.earnedPay.connectedJob.employerName}.
                      </T>
                    ) : null}
                  </>
                ) : (
                  <>
                    <T v="h3">{tr('Finish a shift. Take some of your pay.')}</T>
                    <T v="small">
                      {tr('Standard fee is 2%, max £2. Regular use drops it to 1.5%. Money in the Kalo Pot drops it to 1%. It comes off payday.')}
                    </T>
                    <Button small label={tr('Connect Your Job')} onPress={() => router.push('/connect-job')} />
                  </>
                )}
              </Glass>
            ) : null}

            {lender ? (
              <Glass testID="pot-live">
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="eyebrow">{tr('Your Kalo Pot')}</T>
                  <T v="small">{s.pot.myMix === 'earned_core' ? tr('Earned-Wage Core') : tr('Balanced')}</T>
                </Row>
                <T v="h3">{tr('Your money in the private pot')}</T>
                <T v="num" testID="pot-mine">
                  {maskable(s.pot.myContribution, hide)}
                </T>
                <KV
                  k={tr('Illustrative yearly target')}
                  v={`${formatBps(s.pot.targetRateMinBps)}–${formatBps(s.pot.targetRateMaxBps)}`}
                  testID="pot-target-range"
                />
                <T v="small">
                  {' '}
                  {tr(
                    'Your money goes into Kalo’s private community pot. Aim to earn a small share of draw fees over {{1}}, as paychecks settle. While your money is in, Anytime Pay is 1% (max £1).',
                    { '1': tx(s.pot.returnWindow) },
                  )}{' '}
                </T>
                <T v="fine">
                  {' '}
                  {tr('Private pot — nobody sees names or employers. Illustrative {{1}}% lender share. Not guaranteed. Capital at risk.', {
                    '1': s.pot.lenderFeeSharePercent,
                  })}{' '}
                </T>
              </Glass>
            ) : null}

            <Glass testID="home-upcoming">
              <T v="eyebrow">{tr('Coming up')}</T>
              <T v="h3">{tr('Payday and repayments')}</T>
              {borrower && s.earnedPay.linked ? (
                <>
                  <KV k={tr('Expected paycheck')} v={gbp(s.earnedPay.expectedPay)} />
                  <KV k={tr('Payday deduction')} v={gbp(s.earnedPay.paydayDeduction)} />
                  <KV k={tr('Left on payday')} v={gbp(s.earnedPay.paydayRemaining)} />
                  <T v="small">{tr('Draws come off this simulated paycheck. Tips and bonuses stay until payday.')}</T>
                </>
              ) : borrower ? (
                <T v="small">{tr('Connect your job to see payday amounts from your verified shifts.')}</T>
              ) : null}
              {nextInstalment ? (
                <KV k={tr('Credit due {{1}}', { '1': txMonth(nextInstalment.dueLabel) })} v={gbp(nextInstalment.amount)} />
              ) : credit ? (
                <T v="small">{tr('No credit repayment is due right now.')}</T>
              ) : null}
              {!borrower && !nextInstalment ? <T v="small">{tr('Nothing is due. Put in or check Learn if you want a recap.')}</T> : null}
            </Glass>

            <Glass testID="home-activity">
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="h3">{tr('Recent activity')}</T>
                <Button small variant="ghost" label={tr('See all')} onPress={() => router.push('/activity')} />
              </Row>
              {recent.length === 0 ? (
                <Empty icon="clock" title={tr('No activity yet')} body={tr('Put-ins, draws, deposits and payday will show here.')} />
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
                  label={s.earnedPay.connectedJob ? tr('Connected Job') : tr('Connect Your Job')}
                  variant="ghost"
                  onPress={() => router.push('/connect-job')}
                />
              ) : null}
              {credit ? <Button testID="home-credit" label={tr('Credit-builder')} variant="ghost" onPress={() => router.push('/credit')} /> : null}
              <Button testID="home-portal" label={tr('Financial Portal')} variant="ghost" onPress={() => router.push('/portal')} />
              <Button testID="home-marketplace" label={tr('Grow & Protect')} variant="ghost" onPress={() => router.push('/marketplace')} />
              {borrower ? <Button testID="home-employers" label={tr('Employer perk')} variant="ghost" onPress={() => router.push('/employers')} /> : null}
            </View>

            <Glass testID="home-learn-tip">
              <T v="eyebrow">{tr('Learn')}</T>
              <T v="h3">{tx(lessonById('caps').title)}</T>
              <T v="small">{tx(lessonById('caps').body)}</T>
            </Glass>

            <Row gap={S.sm} style={{ alignItems: 'flex-start' }}>
              <Icon name="shield" size={18} color={C.accentHi} />
              <T v="small" style={{ flex: 1 }}>
                {' '}
                {tr('Lenders never see worker names or employers. Kalo uses identity only for verification. Capital at risk. Prototype, test money only.')}{' '}
              </T>
            </Row>
          </Screen>
        )
      }}
    </WithState>
  )
}
