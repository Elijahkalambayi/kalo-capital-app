import { router } from 'expo-router'
import { View } from 'react-native'
import { Logo, StatusPill } from '@/components/Brand'
import { Icon, type IconName } from '@/components/Icon'
import { T } from '@/components/Text'
import { TermsLink } from '@/components/TermsBits'
import { Button, Glass, Notice, Row, Screen } from '@/components/ui'
import { API_URL } from '@/lib/config'
import { useHealth } from '@/lib/queries'
import { ThemeToggle } from '@/components/ThemeToggle'
import { useColors } from '@/theme/ThemeProvider'
import { S } from '@/theme/tokens'

const POINTS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'briefcase',
    title: 'Workers · Anytime Pay',
    body: 'Finish your shift, then take some of the pay you already earned. Standard fee is 2%, max £2. Regular use drops it to 1.5%. Money in the Kalo Pot drops it to 1%. It comes off payday. Not a payday loan.',
  },
  {
    icon: 'plus',
    title: 'Lenders · Kalo Pot',
    body: 'Put money in from £1 and aim to earn a small share of draw fees over 1–2 months, as paychecks settle. Private pot — nobody sees names or employers. Illustrative, not guaranteed. Capital at risk.',
  },
  {
    icon: 'book',
    title: 'Employers',
    body: 'Offer Anytime Pay as a workplace perk.',
  },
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
      <View style={{ gap: S.sm, marginTop: S.lg }}>
        <StatusPill>Demo · test money only</StatusPill>
        <T v="display">Get paid after your shift.</T>
        <T style={{ fontSize: 18, lineHeight: 25, color: C.onDark }}>
          Finish work and take some of the pay you already earned. Or put £1 in and aim to earn a small share of draw fees over 1–2 months.
        </T>
        <T v="muted">Try it with £100 of test money. This is a demo. Capital at risk.</T>
      </View>
      <View style={{ gap: S.sm }}>
        <Button testID="cta-signup" label="Try the demo" icon="arrowRight" onPress={() => router.push('/signup')} />
        <Button testID="cta-login" label="Log in" variant="ghost" onPress={() => router.push('/login')} />
        <TermsLink testID="welcome-terms-link" />
      </View>
      <View style={{ gap: S.sm }}>
        {POINTS.map((p) => (
          <Glass key={p.title} pad={S.lg}>
            <Row gap={S.md} style={{ alignItems: 'flex-start' }}>
              <Icon name={p.icon} size={20} color={C.accentHi} />
              <View style={{ flex: 1, gap: 4 }}>
                <T v="h3">{p.title}</T>
                <T v="muted" style={{ fontSize: 14 }}>
                  {p.body}
                </T>
              </View>
            </Row>
          </Glass>
        ))}
      </View>
      {health.isError ? (
        <Notice testID="api-unreachable" tone="warn" title="Can’t reach Kalo right now">
          {`This preview can’t reach the Kalo API at ${API_URL}. Start it locally with npm run dev, or check the README. You can’t create an account until it’s back.`}
        </Notice>
      ) : null}
      <Glass>
        <Row gap={S.md} style={{ alignItems: 'flex-start' }}>
          <Icon name="shield" size={20} color={C.accentHi} />
          <View style={{ flex: 1, gap: 4 }}>
            <T v="h3">This is a demo</T>
            <T v="muted" style={{ fontSize: 14 }}>
              Everything uses simulated test money. Never enter real bank or card details — Kalo will never ask for them here.
            </T>
          </View>
        </Row>
      </Glass>
    </Screen>
  )
}
