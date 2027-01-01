import { lessonById } from '@kalo/shared'
import { View } from 'react-native'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Glass, Screen } from '@/components/ui'

export default function Employers() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Employer perk" close />
      <Screen testID="employers" padTop={false}>
        <View style={{ gap: 4 }}>
          <T v="title">Employer perk</T>
          <T v="muted">How a workplace could offer Anytime Pay. This prototype does not move real wages.</T>
        </View>
        <Glass>
          <T v="eyebrow">For workplaces</T>
          <T v="h3">Offer Kalo as a staff perk</T>
          <T v="muted" style={{ fontSize: 14 }}>
            Employers can offer Anytime Pay so staff can draw verified wages before payday. Pay unlocks only after a punched shift. If a worker did not punch in
            and out that day, that day pays £0. Repayment is deducted from the final paycheck. The employer may be charged a perk or platform fee so the cost
            does not fall heavily on workers.
          </T>
        </Glass>
        <Glass testID="employers-learn">
          <T v="eyebrow">Learn</T>
          <T v="h3">{lessonById('employer').title}</T>
          <T v="small">{lessonById('employer').body}</T>
          <T v="small">{lessonById('punch').body}</T>
        </Glass>
      </Screen>
    </View>
  )
}
