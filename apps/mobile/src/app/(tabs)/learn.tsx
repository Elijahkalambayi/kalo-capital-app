import { LESSONS } from '@kalo/shared'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Icon, type IconName } from '@/components/Icon'
import { T } from '@/components/Text'
import { Glass, Row, Screen } from '@/components/ui'
import { useColors } from '@/theme/ThemeProvider'

const ICONS: Record<string, IconName> = {
  caps: 'gauge',
  fee: 'pound',
  pot: 'wallet',
  split: 'chart',
  punch: 'clock',
  credit: 'credit',
  employer: 'briefcase',
}

export default function Learn() {
  const C = useColors()
  return (
    <WithState>
      {(_s, refetch, refreshing) => (
        <Screen testID="learn" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">Learn</T>
            <T v="title">How Anytime Pay works</T>
            <T v="muted">Short lessons in plain English. You can also open them from Put In or Get paid now. This prototype uses test money only.</T>
          </View>
          {LESSONS.map((lesson, i) => (
            <Glass key={lesson.id} testID={`lesson-${lesson.id}`}>
              <Row style={{ alignItems: 'flex-start' }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: C.accentBg,
                  }}
                >
                  <Icon name={ICONS[lesson.id] ?? 'book'} size={18} color={C.accentHi} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <T v="fine">Lesson {i + 1}</T>
                  <T v="h3">{lesson.title}</T>
                  <T v="muted" style={{ fontSize: 14 }}>
                    {lesson.body}
                  </T>
                </View>
              </Row>
            </Glass>
          ))}
          <Glass>
            <Row style={{ alignItems: 'flex-start' }}>
              <Icon name="alert" size={18} color={C.warn} />
              <T v="small" style={{ flex: 1 }}>
                Capital at risk. Kalo Capital is not authorised by the FCA. No real money, credit or wages move in this prototype.
              </T>
            </Row>
          </Glass>
        </Screen>
      )}
    </WithState>
  )
}
