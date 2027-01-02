import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'
import { Logo } from '@/components/Brand'
import { useReducedMotion } from '@/lib/reducedMotion'

const BLACK = '#000000'
const LOGO = '#f5f5f2'

/** Full-motion intro timeline (ms). Reduced motion uses a much shorter version. */
export const INTRO_TIMING = { blackMs: 1000, fadeInMs: 1800, holdMs: 1400, fadeOutMs: 500 } as const

/** Survives in-app navigation; a full reload starts a new JS runtime and plays again. */
let introPlayed = false

export function hasIntroPlayed() {
  return introPlayed
}

const introListeners = new Set<() => void>()

/** Calls cb once the intro has finished (immediately if it already has). Returns an unsubscribe. */
export function whenIntroDone(cb: () => void): () => void {
  if (introPlayed) {
    cb()
    return () => undefined
  }
  introListeners.add(cb)
  return () => {
    introListeners.delete(cb)
  }
}

/**
 * First-open / page-load splash: black, then the Kalō logo fades in, holds, and
 * the overlay fades out onto the welcome (or restored) screen.
 */
export function IntroSplash({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion()
  const [visible, setVisible] = useState(!introPlayed)
  const logoOpacity = useRef(new Animated.Value(0)).current
  const overlayOpacity = useRef(new Animated.Value(1)).current
  const started = useRef(false)

  useEffect(() => {
    if (introPlayed) {
      onDone()
      return
    }
    if (started.current) return
    started.current = true

    // About 1s of black, a slow ~1.8s logo fade-in, a ~1.4s hold, then out to the welcome screen.
    const blackMs = reduced ? 180 : INTRO_TIMING.blackMs
    const fadeInMs = reduced ? 280 : INTRO_TIMING.fadeInMs
    const holdMs = reduced ? 160 : INTRO_TIMING.holdMs
    const fadeOutMs = reduced ? 220 : INTRO_TIMING.fadeOutMs

    const timeline = Animated.sequence([
      Animated.delay(blackMs),
      Animated.timing(logoOpacity, { toValue: 1, duration: fadeInMs, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(holdMs),
      Animated.timing(overlayOpacity, { toValue: 0, duration: fadeOutMs, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ])

    timeline.start(({ finished }) => {
      if (!finished) return
      introPlayed = true
      setVisible(false)
      onDone()
      for (const cb of [...introListeners]) cb()
      introListeners.clear()
    })

    return () => timeline.stop()
  }, [logoOpacity, overlayOpacity, onDone, reduced])

  if (!visible) return null

  return (
    <Animated.View
      testID="intro-splash"
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, { backgroundColor: BLACK, opacity: overlayOpacity, zIndex: 80, alignItems: 'center', justifyContent: 'center' }]}
    >
      <View testID="intro-logo" accessibilityLabel="Kalō Capital">
        <Animated.View style={{ opacity: logoOpacity }}>
          <Logo height={56} color={LOGO} />
        </Animated.View>
      </View>
    </Animated.View>
  )
}
