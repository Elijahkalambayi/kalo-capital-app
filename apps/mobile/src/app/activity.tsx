import { View } from 'react-native'
import { ActivityRow, WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { Divider, Empty, Glass, Screen } from '@/components/ui'
import { S } from '@/theme/tokens'

export default function Activity() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Activity" />
      <WithState>
        {(s, refetch, refreshing) => (
          <Screen testID="activity-screen" padTop={false} onRefresh={refetch} refreshing={refreshing}>
            <Glass>
              {s.recentActivity.length === 0 ? (
                <Empty icon="clock" title="Nothing yet" body="Money you put in, pay you take early, and payday amounts will show up here." />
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
