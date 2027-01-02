import { router } from 'expo-router'
import { LinearGradient } from 'expo-linear-gradient'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Logo } from '@/components/Brand'
import { WelcomeVideo } from '@/components/WelcomeVideo'
import { API_URL } from '@/lib/config'
import { useHealth } from '@/lib/queries'
import { darkColors, F, R, S, TAP } from '@/theme/tokens'
import { T } from '@/components/Text'
import { tap } from '@/components/ui'

const C = darkColors

export default function Welcome() {
  const health = useHealth()
  const insets = useSafeAreaInsets()

  return (
    <View testID="welcome" style={{ flex: 1, backgroundColor: '#000' }}>
      <WelcomeVideo />
      <LinearGradient
        colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.44)', 'rgba(0,0,0,0.82)', 'rgba(0,0,0,0.95)']}
        locations={[0, 0.35, 0.72, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={{
          flex: 1,
          paddingHorizontal: S.xl,
          paddingTop: insets.top + S.xl,
          paddingBottom: Math.max(insets.bottom, S.lg) + S.sm,
          justifyContent: 'space-between',
        }}
      >
        <View style={{ alignItems: 'center', gap: S.md, marginTop: S.xxxl }}>
          <Logo height={42} color={C.onDark} />
          <T testID="welcome-tagline" style={{ fontFamily: F.medium, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: C.onDark, textAlign: 'center' }}>
            Your pay, when you need it.
          </T>
        </View>

        <View style={{ gap: S.sm }}>
          {health.isError ? (
            <View
              testID="api-unreachable"
              style={{ padding: S.md, borderRadius: R.md, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: C.line2 }}
            >
              <T style={{ fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: C.warn, textAlign: 'center' }}>
                {`Can’t reach Kalo right now. Check the API at ${API_URL}.`}
              </T>
            </View>
          ) : null}

          <Pressable
            testID="cta-signup"
            accessibilityRole="button"
            accessibilityLabel="Sign up"
            onPress={() => {
              tap()
              router.push('/signup')
            }}
            style={({ pressed }) => [styles.primary, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
          >
            <T style={{ fontFamily: F.semibold, fontSize: 16, color: '#111111' }}>Sign up</T>
          </Pressable>

          <Pressable
            testID="cta-demo"
            accessibilityRole="button"
            accessibilityLabel="Try demo"
            onPress={() => {
              tap()
              router.push('/signup')
            }}
            style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.9 }]}
          >
            <T style={{ fontFamily: F.semibold, fontSize: 16, color: C.onDark }}>Try demo</T>
          </Pressable>

          <Pressable
            testID="cta-login"
            accessibilityRole="link"
            accessibilityLabel="Log in"
            onPress={() => {
              tap()
              router.push('/login')
            }}
            style={{ minHeight: TAP, alignItems: 'center', justifyContent: 'center' }}
          >
            <T style={{ fontFamily: F.medium, fontSize: 15, color: C.onDark }}>Log in</T>
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  primary: {
    minHeight: TAP + 4,
    borderRadius: R.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f5f5f2',
  },
  secondary: {
    minHeight: TAP + 4,
    borderRadius: R.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245,245,242,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245,245,242,0.28)',
  },
})
