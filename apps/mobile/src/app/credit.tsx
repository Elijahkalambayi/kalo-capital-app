import type { StateDTO } from '@kalo/shared'
import { lessonById } from '@kalo/shared'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Glass, KV, Screen } from '@/components/ui'
import { gbp } from '@/lib/format'
import { tr, tx, useLanguage } from '@/i18n'

export default function CreditBuilder() {
  useLanguage()
  return (
    <View style={{ flex: 1 }}>
      <Header title={tr('My Kalo score')} close />
      <WithState>{(s) => <Body s={s} />}</WithState>
    </View>
  )
}

function Body({ s }: { s: StateDTO }) {
  const paid = s.credit.activeDrawdown?.instalments.filter((i) => i.status === 'paid' || i.status === 'paid_late').length ?? 0
  return (
    <Screen testID="credit-builder" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">{tr('Credit-builder')}</T>
        <T v="muted">{tr('Simple habits and your prototype Trust Score. This is educational only.')}</T>
      </View>
      <Glass>
        <T v="eyebrow">{tr('Your Kalo score')}</T>
        <T v="h3">{tr('Simple habits, a clearer score')}</T>
        <T v="muted" style={{ fontSize: 14 }}>
          {' '}
          {tr(
            'Paying on time, keeping early pay modest, and checking this page each month are simple habits. This is a demo score, not a credit-file decision.',
          )}{' '}
        </T>
        <KV k={tr('Kalo score')} v={String(s.trust.score)} testID="credit-score" />
        <KV k={tr('On-time repayments')} v={String(paid)} />
        <KV k={tr('Anytime Pay taken this period')} v={gbp(s.earnedPay.drawn)} />
      </Glass>
      <Glass testID="credit-learn">
        <T v="eyebrow">{tr('Learn')}</T>
        <T v="h3">{tx(lessonById('credit').title)}</T>
        <T v="small">{tx(lessonById('credit').body)}</T>
      </Glass>
    </Screen>
  )
}
