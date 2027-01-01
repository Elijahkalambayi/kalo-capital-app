import { router } from 'expo-router'
import { View } from 'react-native'
import { Logo, StatusPill } from '@/components/Brand'
import { Icon, type IconName } from '@/components/Icon'
import { T } from '@/components/Text'
import { Button, Glass, Notice, Row, Screen } from '@/components/ui'
import { API_URL } from '@/lib/config'
import { useHealth } from '@/lib/queries'
import { ThemeToggle } from '@/components/ThemeToggle'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

const POINTS: { icon: IconName; label: string }[] = [
  { icon: 'plus', label: 'Put In from £1' },
  { icon: 'briefcase', label: 'Get paid now' },
  { icon: 'book', label: 'Learn how it works' },
]

export default function Welcome() {
  const health = useHealth()
  const C = useColors()
  return (
    <Screen testID="welcome">
      <Row style={{ justifyContent: 'space-between', marginTop: S.sm }}>
        <Logo height={30} />
        <ThemeToggle testID="theme-toggle-welcome" />
      </Row>
      <View style={{ gap: S.lg, marginTop: S.xxl }}>
        <StatusPill>In development · Prototype</StatusPill>
        <T v="display">Anytime Pay, funded together.</T>
        <T style={{ fontSize: 19, lineHeight: 26, color: C.onDark }}>Put in to a blindfolded community pot. Take out earned pay when you need it.</T>
        <T v="muted">Try it with £100 of test money. Lenders never see worker names or employers. Capital at risk.</T>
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
