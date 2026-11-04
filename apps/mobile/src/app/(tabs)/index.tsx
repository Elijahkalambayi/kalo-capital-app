import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import { ActivityRow, AdvanceMonth, WithState } from '@/components/AppBits'
import { Logo, MiniRing } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { ActionTile, Divider, Empty, Glass, Notice, Row, Screen, SectionTitle } from '@/components/ui'
import { gbp, maskable } from '@/lib/format'
import { C, S } from '@/theme/tokens'

export default function Home() {
  return (
    <WithState>
      {(s, refetch, refreshing) => {
        const hide = s.settings.hideBalances
        const net = s.balances.wallet + s.balances.invested - s.balances.creditOutstanding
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
            </View>

            <Glass testID="wallet-card">
              <T v="eyebrow">Wallet · test money</T>
              <T v="display" testID="wallet-balance" style={{ fontSize: 40, lineHeight: 46 }}>
                {maskable(s.balances.wallet, hide, s.currency)}
              </T>
              <Row gap={S.lg} style={{ flexWrap: 'wrap' }}>
                <T v="small">Invested {maskable(s.balances.invested, hide)}</T>
                {s.balances.creditOutstanding > 0 ? <T v="small">Credit owed {maskable(s.balances.creditOutstanding, hide)}</T> : null}
                <T v="small">Net {maskable(net, hide)}</T>
              </Row>
              <Row gap={S.sm} style={{ marginTop: S.sm }}>
                <ActionTile testID="home-deposit" label="Add money" icon="plus" onPress={() => router.push('/deposit')} />
                <ActionTile testID="home-withdraw" label="Withdraw" icon="arrowUpRight" onPress={() => router.push('/withdraw')} />
                <ActionTile testID="home-invest" label="Invest" icon="seed" onPress={() => router.push('/invest')} />
              </Row>
            </Glass>

            {s.pendingPayments.length > 0 ? (
              <Notice testID="pending-payments" tone="info" title="Payment in progress">
                {s.pendingPayments
                  .map((p) => `${p.direction === 'inbound' ? 'Deposit' : 'Withdrawal'} of ${gbp(p.amount, p.currency)} is ${p.status}.`)
                  .join(' ')}
              </Notice>
            ) : null}

            <Pressable
              testID="home-trust"
              accessibilityRole="button"
              accessibilityLabel={`Trust Score ${s.trust.score}. ${s.trust.band.label}`}
              onPress={() => router.push('/trust')}
            >
              <Glass>
                <Row>
                  <MiniRing value={s.trust.score} size={56} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="eyebrow">Trust Score</T>
                    <T v="h3">{s.trust.band.label}</T>
                    <T v="small" numberOfLines={2}>
                      {s.trust.tips[0] ?? 'Keep going — consistency builds trust.'}
                    </T>
                  </View>
                  <Icon name="arrowRight" size={18} color={C.onDark3} />
                </Row>
              </Glass>
            </Pressable>

            <Row gap={S.sm} style={{ alignItems: 'stretch' }}>
              <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel="Credit" onPress={() => router.push('/credit')}>
                <Glass style={{ flex: 1 }} pad={S.lg}>
                  <T v="eyebrow">Credit</T>
                  {s.credit.activeDrawdown ? (
                    <>
                      <T v="num">{maskable(s.credit.activeDrawdown.outstanding, hide)}</T>
                      <T v="small">
                        {s.credit.activeDrawdown.next
                          ? `Next ${gbp(s.credit.activeDrawdown.next.amount - s.credit.activeDrawdown.next.paid)} · ${s.credit.activeDrawdown.next.dueLabel}`
                          : 'All paid'}
                      </T>
                    </>
                  ) : s.credit.status === 'approved' ? (
                    <>
                      <T v="num">{gbp(s.credit.limit)}</T>
                      <T v="small">Available limit</T>
                    </>
                  ) : (
                    <>
                      <T v="h3">Check eligibility</T>
                      <T v="small">From score {s.credit.minScore}</T>
                    </>
                  )}
                </Glass>
              </Pressable>
              <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel="Portfolio" onPress={() => router.push('/invest')}>
                <Glass style={{ flex: 1 }} pad={S.lg}>
                  <T v="eyebrow">Portfolio</T>
                  <T v="num">{maskable(s.portfolio.principalOutstanding, hide)}</T>
                  <T v="small">Earned {maskable(s.portfolio.interestEarned, hide)}</T>
                </Glass>
              </Pressable>
            </Row>

            <AdvanceMonth s={s} />

            <Glass testID="activity">
              <SectionTitle
                title="Recent activity"
                right={
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/activity')}
                    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
                  >
                    <T style={{ color: C.accentHi, fontSize: 14 }}>See all</T>
                  </Pressable>
                }
              />
              {s.recentActivity.length === 0 ? (
                <Empty icon="clock" title="Nothing yet" body="Your deposits, investments and repayments will appear here." />
              ) : (
                s.recentActivity.slice(0, 5).map((a, i) => (
                  <View key={a.id} style={{ gap: S.md }}>
                    {i > 0 ? <Divider /> : null}
                    <ActivityRow a={a} hide={hide} />
                  </View>
                ))
              )}
            </Glass>
          </Screen>
        )
      }}
    </WithState>
  )
}
