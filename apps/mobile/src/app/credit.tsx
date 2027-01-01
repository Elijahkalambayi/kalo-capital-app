import type { StateDTO } from '@kalo/shared'
import { lessonById } from '@kalo/shared'
import { View } from 'react-native'
import { WithState } from '@/components/AppBits'
import { Header } from '@/components/Header'
import { T } from '@/components/Text'
import { Glass, KV, Screen } from '@/components/ui'
import { gbp } from '@/lib/format'

export default function CreditBuilder() {
  return (
    <View style={{ flex: 1 }}>
      <Header title="Credit-builder" close />
      <WithState>{(s) => <Body s={s} />}</WithState>
    </View>
  )
}

function Body({ s }: { s: StateDTO }) {
  const paid = s.credit.activeDrawdown?.instalments.filter((i) => i.status === 'paid' || i.status === 'paid_late').length ?? 0
  return (
    <Screen testID="credit-builder" padTop={false}>
      <View style={{ gap: 4 }}>
        <T v="title">Credit-builder</T>
        <T v="muted">Simple habits and your prototype Trust Score. This is educational only.</T>
      </View>
      <Glass>
        <T v="eyebrow">Kalo credit history</T>
        <T v="h3">Build a steadier record</T>
        <T v="muted" style={{ fontSize: 14 }}>
          Paying on time, keeping Anytime Pay draws modest, and checking this page each month are simple habits. This is a prototype score, not a credit-file
          decision.
        </T>
        <KV k="Trust Score" v={String(s.trust.score)} testID="credit-score" />
        <KV k="On-time repayments" v={String(paid)} />
        <KV k="Anytime Pay drawn this period" v={gbp(s.earnedPay.drawn)} />
      </Glass>
      <Glass testID="credit-learn">
        <T v="eyebrow">Learn</T>
        <T v="h3">{lessonById('credit').title}</T>
        <T v="small">{lessonById('credit').body}</T>
      </Glass>
    </Screen>
  )
}
