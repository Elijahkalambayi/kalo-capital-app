import { useEffect, useRef, useState } from 'react'
import { Animated } from 'react-native'
import { whenIntroDone } from '@/components/IntroSplash'
import { WELCOME_CLIPS, WELCOME_CROSSFADE_MS, WELCOME_HOLD_MS, WELCOME_PREROLL_MS } from './clips'

/** Safety margin so a clip never reaches its end (and loops) while it is still visible. */
const END_MARGIN_MS = 200
const MIN_HOLD_MS = 1200

/**
 * Advances the welcome playlist.
 *
 * Each clip plays once per scene: it starts (hidden) `WELCOME_PREROLL_MS` before its
 * crossfade so frames are already flowing, fades in over `WELCOME_CROSSFADE_MS`, holds,
 * then fades out. The hold is fitted to the clip's real length (via `getDurationMs`) so a
 * short clip is never seen jumping back to its first frame; it is capped at
 * `WELCOME_HOLD_MS` for long clips. Nothing advances until the intro splash has finished,
 * so the opening clip is actually seen.
 *
 * Phases per transition: `preroll` (next clip starts playing under the current one),
 * then `incoming` (crossfade), then the swap (`index` moves on).
 */
export function useClipCycle(enabled: boolean, getDurationMs?: (index: number) => number | undefined) {
  const count = WELCOME_CLIPS.length
  const [index, setIndex] = useState(0)
  const [incoming, setIncoming] = useState<number | null>(null)
  const [preroll, setPreroll] = useState(false)
  const [started, setStarted] = useState(false)
  const fade = useRef(new Animated.Value(0)).current
  const firstScene = useRef(true)
  const durationRef = useRef(getDurationMs)
  durationRef.current = getDurationMs

  useEffect(() => whenIntroDone(() => setStarted(true)), [])

  useEffect(() => {
    if (!enabled || !started || count < 2 || incoming !== null) return
    const next = (index + 1) % count
    // How far into the clip playback already is when its hold begins.
    const elapsed = firstScene.current ? 0 : WELCOME_PREROLL_MS + WELCOME_CROSSFADE_MS
    const duration = durationRef.current?.(index)
    const fitted = duration && Number.isFinite(duration) ? duration - elapsed - WELCOME_CROSSFADE_MS - END_MARGIN_MS : WELCOME_HOLD_MS
    const hold = Math.max(MIN_HOLD_MS, Math.min(WELCOME_HOLD_MS, fitted))
    const prerollAt = Math.max(0, hold - WELCOME_PREROLL_MS)

    let anim: Animated.CompositeAnimation | null = null
    const t1 = setTimeout(() => setPreroll(true), prerollAt)
    const t2 = setTimeout(() => {
      setIncoming(next)
      fade.setValue(0)
      anim = Animated.timing(fade, { toValue: 1, duration: WELCOME_CROSSFADE_MS, useNativeDriver: true })
      anim.start(({ finished }) => {
        if (!finished) return
        firstScene.current = false
        setIndex(next)
        setIncoming(null)
        setPreroll(false)
        fade.setValue(0)
      })
    }, hold)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [count, enabled, started, fade, index, incoming])

  return { index, incoming, preroll, started, fade, nextIndex: count ? (index + 1) % count : 0 }
}
