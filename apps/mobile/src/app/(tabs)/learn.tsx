import { LESSONS } from '@kalo/shared'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Glass, Row, Screen } from '@/components/ui'
import { C } from '@/theme/tokens'

export default function Learn() {
  return (
    <WithState>
      {(_s, refetch, refreshing) => (
        <Screen testID="learn" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">Learn</T>
            <T v="title">How Anytime Pay works</T>
            <T v="muted">Short lessons you can also open from the screens where you Put In or Take Out. This prototype uses test money only.</T>
          </View>
          {LESSONS.map((lesson) => (
            <Glass key={lesson.id} testID={`lesson-${lesson.id}`}>
              <T v="h3">{lesson.title}</T>
              <T v="muted" style={{ fontSize: 14 }}>
                {lesson.body}
              </T>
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
