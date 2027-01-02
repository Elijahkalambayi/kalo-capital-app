import { lessonById } from '@kalo/shared'
import { router } from 'expo-router'
import { View } from 'react-native'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Button, Glass, Screen } from '@/components/ui'
import { tr, tx, useLanguage } from '@/i18n'

export default function Employers() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('Workplace perk')} close />
      <Screen testID="employers" padTop={false}>
        <View style={{ gap: 4 }}>
          <T v="title">{tr('Employer perk')}</T>
          <T v="muted">{tr('How a workplace could offer Anytime Pay. This prototype does not move real wages.')}</T>
        </View>
        <Glass>
          <T v="eyebrow">{tr('For workplaces')}</T>
          <T v="h3">{tr('Offer Anytime Pay as a perk')}</T>
          <T v="muted" style={{ fontSize: 14 }}>
            {' '}
            {tr(
              'Let staff take some of the pay they already earned after a finished shift. If they did not finish the shift, that day pays £0. What they take comes off payday. The employer may pay a perk fee so workers are not left carrying the cost.',
            )}{' '}
          </T>
        </Glass>
        <Button testID="employers-portal" label={tr('Open Employer Pilot Portal')} onPress={() => router.push('/employer-portal')} />
        <Glass testID="employers-learn">
          <T v="eyebrow">{tr('Learn')}</T>
          <T v="h3">{tx(lessonById('employer').title)}</T>
          <T v="small">{tx(lessonById('employer').body)}</T>
          <T v="small">{tx(lessonById('punch').body)}</T>
        </Glass>
      </Screen>
    </View>
  )
}
