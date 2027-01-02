import { router } from 'expo-router'
import { View } from 'react-native'
import { ActivityRow, AdvanceMonth, WithState } from '@/components/AppBits'
import { T } from '@/components/Text'
import { ActionTile, Divider, Empty, Glass, Notice, Row, Screen, SectionTitle } from '@/components/ui'
import { gbp, maskable } from '@/lib/format'
import { S } from '@/theme/tokens'
import { tr, useLanguage } from '@/i18n'

export default function Wallet() {
  useLanguage()
  return (
    <WithState>
      {(s, refetch, refreshing) => {
        const hide = s.settings.hideBalances
        return (
          <Screen testID="wallet" onRefresh={refetch} refreshing={refreshing}>
            <View style={{ gap: 4 }}>
              <T v="eyebrow">{tr('Wallet')}</T>
              <T v="title">{tr('Your test money')}</T>
              <T v="muted">{tr('Add or withdraw simulated money. Nothing here is a real bank transfer.')}</T>
            </View>
            <Glass testID="wallet-card-tab">
              <T v="eyebrow">{tr('Available')}</T>
              <T v="display" testID="wallet-tab-balance" style={{ fontSize: 36, lineHeight: 42 }}>
                {maskable(s.balances.wallet, hide, s.currency)}
              </T>
              <T v="small">
                {tr('You put in')} {maskable(s.pot.myContribution, hide)}
              </T>
              {s.balances.pendingWithdrawals > 0 ? (
                <T v="small">
                  {tr('Withdrawals in progress')} {gbp(s.balances.pendingWithdrawals)}
                </T>
              ) : null}
              <Row gap={S.sm} style={{ marginTop: S.sm }}>
                <ActionTile testID="home-deposit" label={tr('Add money')} icon="plus" onPress={() => router.push('/deposit')} />
                <ActionTile testID="home-withdraw" label={tr('Withdraw')} icon="arrowUpRight" onPress={() => router.push('/withdraw')} />
              </Row>
            </Glass>

            {s.pendingPayments.length > 0 ? (
              <Notice testID="pending-payments" tone="info" title={tr('Payment in progress')}>
                {s.pendingPayments
                  .map((p) =>
                    tr('{{1}} of {{2}} is {{3}}.', {
                      '1': p.direction === 'inbound' ? 'Deposit' : 'Withdrawal',
                      '2': gbp(p.amount, p.currency),
                      '3': p.status,
                    }),
                  )
                  .join(' ')}
              </Notice>
            ) : null}

            <AdvanceMonth s={s} />

            <Glass testID="activity">
              <SectionTitle title={tr('Activity')} eyebrow={tr('Latest movements')} />
              {s.recentActivity.length === 0 ? (
                <Empty icon="clock" title={tr('Nothing yet')} body={tr('Money you put in, pay you take early, and payday amounts will show up here.')} />
              ) : (
                s.recentActivity.map((a, i) => (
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
