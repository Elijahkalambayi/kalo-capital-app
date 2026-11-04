import { router } from 'expo-router'
import { View } from 'react-native'
import { Logo, StatusPill } from '@/components/Brand'
import { Icon, type IconName } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Glass, Notice, Row, Screen } from '@/components/ui'
import { API_URL } from '@/lib/config'
import { useHealth } from '@/lib/queries'
import { C, S } from '@/theme/tokens'

const POINTS: { icon: IconName; label: string }[] = [
  { icon: 'pound', label: 'Invest from £1' },
  { icon: 'gauge', label: 'Behavioural Trust Score' },
  { icon: 'book', label: 'Financial education' },
]

export default function Welcome() {
  const health = useHealth()
  return (
    <Screen testID="welcome">
      <Row style={{ justifyContent: 'space-between', marginTop: S.sm }}>
        <Logo height={30} />
      </Row>
      <View style={{ gap: S.lg, marginTop: S.xxl }}>
        <StatusPill>In development · Prototype</StatusPill>
        <T v="display">A new way to think about money.</T>
        <T style={{ fontSize: 19, lineHeight: 26, color: C.onDark }}>Invest from £1. Access responsible credit. Build financial trust.</T>
        <T v="muted">Try the full Kalo experience with £100 of test money: back small businesses, build your Trust Score and unlock fair credit.</T>
      </View>
      <View style={{ gap: S.md, marginTop: S.md }}>
        <Button testID="cta-signup" label="Create a demo account" icon="arrowRight" onPress={() => router.push('/signup')} />
        <Button testID="cta-login" label="Log in" variant="ghost" onPress={() => router.push('/login')} />
      </View>
      <Row style={{ flexWrap: 'wrap', gap: S.lg, marginTop: S.sm }}>
        {POINTS.map((p) => (
          <Row key={p.label} gap={6}>
            <Icon name={p.icon} size={16} color={C.accentHi} />
            <T v="small" style={{ color: C.onDark2 }}>
              {p.label}
            </T>
          </Row>
        ))}
      </Row>
      {health.isError ? (
        <Notice testID="api-unreachable" tone="warn" title="Backend not reachable">
          {`This preview can’t reach the Kalo API at ${API_URL}. The API runs locally (npm run dev) until it is deployed to Cloudflare Workers — see the README. Accounts can’t be created until it’s reachable.`}
        </Notice>
      ) : null}
      <Glass>
        <Row gap={S.md} style={{ alignItems: 'flex-start' }}>
          <Icon name="shield" size={20} color={C.accentHi} />
          <View style={{ flex: 1, gap: 4 }}>
            <T v="h3">What this prototype is</T>
            <T v="muted" style={{ fontSize: 14 }}>
              Everything runs on a simulated money provider. Never enter real bank or card details — Kalo will never ask for them here.
            </T>
          </View>
        </Row>
      </Glass>
    </Screen>
  )
}
