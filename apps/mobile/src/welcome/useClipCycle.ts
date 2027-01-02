import { useEffect, useRef, useState } from 'react'
import { Animated } from 'react-native'
import { whenIntroDone } from '@/components/IntroSplash'
import { WELCOME_CLIPS, WELCOME_CROSSFADE_MS, WELCOME_HOLD_MS } from './clips'

/**
 * Advances the welcome playlist: hold, then a one-second crossfade to the next clip.
 * The first clip's hold only starts once the intro splash has finished, so the
 * opening clip (Manchester) is actually seen rather than playing behind the splash.
 */
export function useClipCycle(enabled: boolean) {
  const count = WELCOME_CLIPS.length
  const [index, setIndex] = useState(0)
  const [incoming, setIncoming] = useState<number | null>(null)
  const fade = useRef(new Animated.Value(0)).current
  const busy = useRef(false)
  const [introDone, setIntroDone] = useState(false)

  useEffect(() => whenIntroDone(() => setIntroDone(true)), [])

  useEffect(() => {
    if (!enabled || !introDone || count < 2) return
    const hold = setTimeout(() => {
      if (busy.current) return
      busy.current = true
      const next = (index + 1) % count
      setIncoming(next)
      fade.setValue(0)
      Animated.timing(fade, { toValue: 1, duration: WELCOME_CROSSFADE_MS, useNativeDriver: true }).start(({ finished }) => {
        busy.current = false
        if (!finished) return
        setIndex(next)
        setIncoming(null)
        fade.setValue(0)
      })
    }, WELCOME_HOLD_MS)
    return () => clearTimeout(hold)
  }, [count, enabled, introDone, fade, index])

  return { index, incoming, fade, nextIndex: count ? (index + 1) % count : 0 }
}
