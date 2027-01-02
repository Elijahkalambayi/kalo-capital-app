import { View } from 'react-native'
import { ActivityRow, WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Divider, Empty, Glass, Screen } from '@/components/ui'
import { S } from '@/theme/tokens'
import { tr, useLanguage } from '@/i18n'

export default function Activity() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Activity')} />
      <WithState>
        {(s, refetch, refreshing) => (
          <Screen testID="activity-screen" padTop={false} onRefresh={refetch} refreshing={refreshing}>
            <Glass>
              <T v="muted">{tr('A clean list of your demo movements. Amounts are test money only.')}</T>
              {s.recentActivity.length === 0 ? (
                <Empty icon="clock" title={tr('Nothing yet')} body={tr('Money you put in, pay you take early, and payday amounts will show up here.')} />
              ) : (
                s.recentActivity.map((a, i) => (
                  <View key={a.id} style={{ gap: S.md }}>
                    {i > 0 ? <Divider /> : null}
                    <ActivityRow a={a} hide={s.settings.hideBalances} />
                  </View>
                ))
              )}
            </Glass>
          </Screen>
        )}
      </WithState>
    </View>
  )
}
