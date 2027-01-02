import { lessonById } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Glass, Screen } from '@/components/ui'

export default function Employers() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Workplace perk" close />
      <Screen testID="employers" padTop={false}>
        <View style={{ gap: 4 }}>
          <T v="title">Employer perk</T>
          <T v="muted">How a workplace could offer Anytime Pay. This prototype does not move real wages.</T>
        </View>
        <Glass>
          <T v="eyebrow">For workplaces</T>
          <T v="h3">Offer Anytime Pay as a perk</T>
          <T v="muted" style={{ fontSize: 14 }}>
            Let staff take some of the pay they already earned after a finished shift. If they did not finish the shift, that day pays £0. What they take comes
            off payday. The employer may pay a perk fee so workers are not left carrying the cost.
          </T>
        </Glass>
        <Button testID="employers-portal" label="Open Employer Pilot Portal" onPress={() => router.push('/employer-portal')} />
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
