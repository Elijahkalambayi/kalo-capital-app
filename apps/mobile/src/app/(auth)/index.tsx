import { router } from 'expo-router'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useRef } from 'react'
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Logo } from '@/components/Brand'
import { LanguageButton } from '@/components/LanguagePicker'
import { whenIntroDone } from '@/components/IntroSplash'
import { useReducedMotion } from '@/lib/reducedMotion'
import { WelcomeVideo } from '@/components/WelcomeVideo'
import { API_URL } from '@/lib/config'
import { useHealth } from '@/lib/queries'
import { darkColors, F, R, S, TAP } from '@/theme/tokens'
import { T } from '@/components/Text'
import { tap } from '@/components/ui'
import { tr, useLanguage } from '@/i18n'

const C = darkColors

/** Slogan lines fade in one after another once the welcome screen is showing. */
const SLOGAN_STAGGER_MS = 500
const SLOGAN_FADE_MS = 700

function useSloganFade(count: number) {
  const reduced = useReducedMotion()
  const values = useRef(Array.from({ length: count }, () => new Animated.Value(0))).current

  useEffect(() => {
    let anim: Animated.CompositeAnimation | null = null
    const unsubscribe = whenIntroDone(() => {
      if (reduced) {
        values.forEach((v) => v.setValue(1))
        return
      }
      anim = Animated.stagger(
        SLOGAN_STAGGER_MS,
        values.map((v) => Animated.timing(v, { toValue: 1, duration: SLOGAN_FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true })),
      )
      anim.start()
    })
    return () => {
      unsubscribe()
      anim?.stop()
    }
  }, [reduced, values])

  return values
}

export default function Welcome() {
  useLanguage()
  const health = useHealth()
  const insets = useSafeAreaInsets()
  const [payIn, timeIn, subIn] = useSloganFade(3)
  const sloganStyle = { fontFamily: F.medium, fontSize: 24, lineHeight: 30, letterSpacing: -0.4, color: C.onDark, textAlign: 'center' as const }

  return (
    <View testID="welcome" style={{ flex: 1, backgroundColor: '#000' }}>
      <WelcomeVideo />
      <LinearGradient
        colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.44)', 'rgba(0,0,0,0.82)', 'rgba(0,0,0,0.95)']}
        locations={[0, 0.35, 0.72, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={{ position: 'absolute', top: insets.top + S.md, right: S.lg, zIndex: 2 }}>
        <LanguageButton tone="onVideo" testID="language-button-welcome" />
      </View>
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
          <View
            testID="welcome-tagline"
            accessible
            accessibilityRole="header"
            accessibilityLabel={tr('Your pay. Your time.')}
            style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 7 }}
          >
            <Animated.View style={{ opacity: payIn }}>
              <T style={sloganStyle}>{tr('Your pay.')}</T>
            </Animated.View>
            <Animated.View style={{ opacity: timeIn }}>
              <T style={sloganStyle}>{tr('Your time.')}</T>
            </Animated.View>
          </View>
          <Animated.View style={{ opacity: subIn, marginTop: -S.xs }}>
            <T testID="welcome-subline" style={{ fontFamily: F.regular, fontSize: 15, lineHeight: 20, color: C.onDark2, textAlign: 'center' }}>
              {' '}
              {tr('Built for everyone.')}{' '}
            </T>
          </Animated.View>
        </View>

        <View style={{ gap: S.sm }}>
          {health.isError ? (
            <View
              testID="api-unreachable"
              style={{ padding: S.md, borderRadius: R.md, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: C.line2 }}
            >
              <T style={{ fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: C.warn, textAlign: 'center' }}>
                {tr('Can’t reach Kalo right now. Check the API at {{1}}.', { '1': API_URL })}
              </T>
            </View>
          ) : null}

          <Pressable
            testID="cta-signup"
            accessibilityRole="button"
            accessibilityLabel={tr('Sign up')}
            onPress={() => {
              tap()
              router.push('/signup')
            }}
            style={({ pressed }) => [styles.primary, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
          >
            <T style={{ fontFamily: F.semibold, fontSize: 16, color: '#111111' }}>{tr('Sign up')}</T>
          </Pressable>

          <Pressable
            testID="cta-demo"
            accessibilityRole="button"
            accessibilityLabel={tr('Try demo')}
            onPress={() => {
              tap()
              router.push('/signup')
            }}
            style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.9 }]}
          >
            <T style={{ fontFamily: F.semibold, fontSize: 16, color: C.onDark }}>{tr('Try demo')}</T>
          </Pressable>

          <Pressable
            testID="cta-login"
            accessibilityRole="link"
            accessibilityLabel={tr('Log in')}
            onPress={() => {
              tap()
              router.push('/login')
            }}
            style={{ minHeight: TAP, alignItems: 'center', justifyContent: 'center' }}
          >
            <T style={{ fontFamily: F.medium, fontSize: 15, color: C.onDark }}>{tr('Log in')}</T>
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
