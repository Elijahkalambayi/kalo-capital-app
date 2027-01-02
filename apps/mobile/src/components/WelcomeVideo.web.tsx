import { createElement, useCallback, useEffect, useRef, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { useReducedMotion } from '@/lib/reducedMotion'
import { assetUri } from '@/welcome/assetUri'
import { WELCOME_CLIPS, WELCOME_CROSSFADE_MS } from '@/welcome/clips'
import { useClipCycle } from '@/welcome/useClipCycle'

type VideoEl = HTMLVideoElement

const layerFill = {
  position: 'absolute' as const,
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  // Finishes a little before the cycle's swap, so the outgoing layer is fully hidden before its src changes.
  transition: `opacity ${WELCOME_CROSSFADE_MS - 120}ms ease-in-out`,
  willChange: 'opacity',
}

const videoFill = {
  position: 'absolute' as const,
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover' as const,
}

function arm(el: VideoEl | null) {
  if (!el) return
  // iOS Safari only lets a video start without a tap when it is muted and inline. Set both the
  // properties and the attributes (React does not render the `muted` attribute).
  el.muted = true
  el.defaultMuted = true
  el.playsInline = true
  el.loop = true
  if (!el.hasAttribute('muted')) el.setAttribute('muted', '')
  if (!el.hasAttribute('playsinline')) el.setAttribute('playsinline', '')
  if (!el.hasAttribute('webkit-playsinline')) el.setAttribute('webkit-playsinline', '')
}

async function tryPlay(el: VideoEl | null) {
  if (!el) return false
  arm(el)
  try {
    await el.play()
    return true
  } catch {
    return false
  }
}

/** Resolves once the element can play (or after `ms`), so a refused play() can be retried. */
function whenPlayable(el: VideoEl, ms: number) {
  return new Promise<void>((resolve) => {
    if (el.readyState >= 3) return resolve()
    const done = () => {
      el.removeEventListener('canplay', done)
      el.removeEventListener('loadeddata', done)
      clearTimeout(t)
      resolve()
    }
    const t = setTimeout(done, ms)
    el.addEventListener('canplay', done)
    el.addEventListener('loadeddata', done)
  })
}

/** Gestures that can unlock media playback. Listeners are passive and never stop the event, so taps still reach buttons. */
const UNLOCK_EVENTS = ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'click', 'keydown', 'scroll'] as const

/**
 * Web welcome background: two persistent, stacked <video> layers (A/B) that crossfade
 * through WELCOME_CLIPS.
 *
 * - The hidden layer always holds the next clip, preloaded and parked on its first frame.
 * - It starts playing a moment before the crossfade (preroll), so the fade never waits on
 *   a seek or a cold decoder. If the browser refuses to start a hidden layer (iOS can), it
 *   is started again as the fade begins and it becomes visible.
 * - Opacity is a CSS transition (compositor), not a per-frame JS animation.
 * - Each scene is fitted to the clip's real length (see useClipCycle), so short clips
 *   don't visibly loop.
 * - Posters cover the screen until a frame is actually playing. A refused play() is never
 *   final: it is retried when the clip can play, by a watchdog, when the tab comes back,
 *   and on the first touch, click, key or scroll anywhere (autoplay blocked, e.g. Low Power
 *   Mode or an in-app browser).
 */
export function WelcomeVideo() {
  const reduced = useReducedMotion()
  const clips = WELCOME_CLIPS
  const [blocked, setBlocked] = useState(false)
  const [ready, setReady] = useState(false)
  const playVideo = !reduced
  const durations = useRef<Record<string, number>>({})
  const aRef = useRef<VideoEl | null>(null)
  const bRef = useRef<VideoEl | null>(null)
  // Read the real length from whichever layer holds the clip; fall back to what loadedmetadata recorded.
  const getDurationMs = useCallback(
    (i: number) => {
      const id = clips[i]?.id ?? ''
      for (const el of [aRef.current, bRef.current]) {
        if (el && el.dataset.clip === id && Number.isFinite(el.duration) && el.duration > 0) return el.duration * 1000
      }
      return durations.current[id]
    },
    [clips],
  )
  const { index, incoming, preroll, started, nextIndex } = useClipCycle(clips.length > 1, playVideo ? getDurationMs : undefined)

  const current = clips[index] ?? clips[0]
  const next = clips[incoming ?? nextIndex] ?? current
  const aFront = index % 2 === 0
  const aClip = aFront ? current : next
  const bClip = aFront ? next : current
  // Latest layer roles, for listeners and timers that outlive a render.
  const live = useRef({ aFront, fading: false, preroll: false, started: false })
  live.current = { aFront, fading: incoming !== null, preroll, started }
  const front = () => (live.current.aFront ? aRef.current : bRef.current)
  const back = () => (live.current.aFront ? bRef.current : aRef.current)

  // Start the visible layer; if the browser refuses, retry once it can play, then wait for a gesture.
  const startFront = useCallback(async () => {
    const el = live.current.aFront ? aRef.current : bRef.current
    if (!el) return
    if (await tryPlay(el)) return setBlocked(false)
    await whenPlayable(el, 1500)
    const again = live.current.aFront ? aRef.current : bRef.current
    if (again && (await tryPlay(again))) return setBlocked(false)
    setBlocked(true)
  }, [])

  // First scene: start the opening clip from its first frame once the intro has finished.
  useEffect(() => {
    if (!playVideo || !started) return
    const el = front()
    if (el && el.currentTime > 0.05) el.currentTime = 0
    void startFront()
  }, [playVideo, started])

  // Preroll: the hidden next clip starts playing just before the fade (no seek during the fade).
  useEffect(() => {
    if (!playVideo || !preroll) return
    const el = back()
    if (!el) return
    if (el.currentTime > 0.05) el.currentTime = 0
    void tryPlay(el)
  }, [playVideo, preroll])

  // Fade start: if the incoming layer was refused while hidden, start it now that it is becoming
  // visible, and again a little into the fade in case the browser waits until it can be seen.
  useEffect(() => {
    if (!playVideo || incoming === null) return
    const kick = () => {
      const el = back()
      if (el && el.paused) void tryPlay(el)
    }
    kick()
    const timers = [200, 450, 700].map((ms) => setTimeout(kick, ms))
    return () => timers.forEach(clearTimeout)
  }, [playVideo, incoming])

  // After the swap: keep the visible clip playing, park the hidden layer on the clip after next.
  useEffect(() => {
    if (!playVideo || incoming !== null) return
    const el = back()
    if (el && !el.paused) el.pause()
    if (started) void startFront()
  }, [playVideo, index, incoming])

  // Watchdog + tab return: the visible clip should never sit paused (iOS may pause it on its own).
  useEffect(() => {
    if (!playVideo || !started) return
    const kick = () => {
      if (document.visibilityState !== 'visible') return
      const el = front()
      if (el && el.paused && !blocked) void startFront()
    }
    const id = setInterval(kick, 1500)
    document.addEventListener('visibilitychange', kick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', kick)
    }
  }, [playVideo, started, blocked])

  // Autoplay refused: start on the first gesture anywhere. play() is called synchronously inside
  // the gesture (required by iOS), and both layers are unlocked so later scenes start on their own.
  useEffect(() => {
    if (!playVideo || !blocked) return
    const opts = { capture: true, passive: true } as const
    const onGesture = () => {
      const f = front()
      const b = back()
      if (!f) return
      arm(f)
      arm(b)
      f.play()
        .then(() => setBlocked(false))
        .catch(() => undefined)
      if (b && b.paused) {
        b.play()
          .then(() => {
            if (!live.current.preroll && !live.current.fading) {
              b.pause()
              b.currentTime = 0
            }
          })
          .catch(() => undefined)
      }
    }
    for (const ev of UNLOCK_EVENTS) document.addEventListener(ev, onGesture, opts)
    return () => {
      for (const ev of UNLOCK_EVENTS) document.removeEventListener(ev, onGesture, opts)
    }
  }, [playVideo, blocked])

  if (!current || !aClip || !bClip) return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />

  const fading = incoming !== null
  const aOpacity = aFront ? (fading ? 0 : 1) : fading ? 1 : 0
  const bOpacity = aFront ? (fading ? 1 : 0) : fading ? 0 : 1

  const layer = (key: 'a' | 'b', clip: typeof current, opacity: number, ref: typeof aRef) =>
    createElement(
      'div',
      { key, style: { ...layerFill, opacity } },
      createElement('video', {
        ref: (node: VideoEl | null) => {
          ref.current = node
          arm(node)
        },
        src: assetUri(clip.video),
        'data-clip': clip.id,
        muted: true,
        playsInline: true,
        loop: true,
        preload: 'auto',
        controls: false,
        disablePictureInPicture: true,
        style: videoFill,
        onDurationChange: (e: { currentTarget: VideoEl }) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) durations.current[clip.id] = d * 1000
        },
        // Hide the poster only once frames are really moving (loadeddata alone can leave a still frame on iOS).
        onPlaying: () => setReady(true),
      }),
    )

  return (
    <View testID="welcome-video" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} pointerEvents="none">
      <Image source={current.poster} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      {playVideo ? layer('a', aClip, aOpacity, aRef) : null}
      {playVideo ? layer('b', bClip, bOpacity, bRef) : null}
      {!ready && playVideo ? <Image source={current.poster} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : null}
    </View>
  )
}
