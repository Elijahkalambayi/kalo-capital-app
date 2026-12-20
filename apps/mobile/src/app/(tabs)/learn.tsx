import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Icon } from '@/components/Icon'
import { T } from '@/components/Text'
import { Glass, Row, Screen } from '@/components/ui'
import { C } from '@/theme/tokens'

const LESSONS = [
  {
    title: 'One shared pot',
    body: 'People put money into the Kalo Pot. Kalo spreads each put-in across many small, verified worker wage draws. Nobody picks a person.',
  },
  {
    title: 'Blindfolded on purpose',
    body: 'Lenders never see a worker’s name, photo, employer or contact details. Kalo checks identity and work behind the scenes.',
  },
  {
    title: 'Anytime Pay',
    body: 'Pay unlocks only after a completed shift. A worker can then draw 25%, 50% or 75% of verified Day, Week or Month earnings. The draw arrives from the live pot.',
  },
  {
    title: 'A flat access fee',
    body: 'Each draw has a small flat fee of £2 to £3. That fee is not payday-loan interest. On payday, the draw and the fee come off the paycheck.',
  },
  {
    title: 'Target returns',
    body: 'Lender returns are estimated targets funded by those flat fees. They are not guaranteed. Capital is at risk.',
  },
]

export default function Learn() {
  return (
    <WithState>
      {(_s, refetch, refreshing) => (
        <Screen testID="learn" onRefresh={refetch} refreshing={refreshing}>
          <View style={{ gap: 4 }}>
            <T v="eyebrow">Learn</T>
            <T v="title">How Anytime Pay works</T>
            <T v="muted">A short guide to the blindfolded pot. This prototype uses test money only.</T>
          </View>
          {LESSONS.map((lesson) => (
            <Glass key={lesson.title}>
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
