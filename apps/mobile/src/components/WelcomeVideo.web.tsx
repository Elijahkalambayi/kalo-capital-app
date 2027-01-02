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
  el.muted = true
  el.defaultMuted = true
  el.playsInline = true
  el.loop = true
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

/**
 * Web welcome background: two persistent, stacked <video> layers (A/B) that crossfade
 * through WELCOME_CLIPS.
 *
 * - The hidden layer always holds the next clip, preloaded and parked on its first frame.
 * - It starts playing a moment before the crossfade (preroll), so the fade never waits on
 *   a seek or a cold decoder. The visible layer's src is never swapped mid-fade: after a
 *   fade the roles flip and only the now-hidden layer loads the clip after next.
 * - Opacity is a CSS transition (compositor), not a per-frame JS animation.
 * - Each scene is fitted to the clip's real length (see useClipCycle), so short clips
 *   don't visibly loop. Posters cover loading, and cycle alone if autoplay is blocked.
 */
export function WelcomeVideo() {
  const reduced = useReducedMotion()
  const clips = WELCOME_CLIPS
  const [posterOnly, setPosterOnly] = useState(false)
  const [ready, setReady] = useState(false)
  const playVideo = !reduced && !posterOnly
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
  const front = () => (aFront ? aRef.current : bRef.current)
  const back = () => (aFront ? bRef.current : aRef.current)

  // First scene: start the opening clip from its first frame once the intro has finished.
  useEffect(() => {
    if (!playVideo || !started) return
    const el = front()
    if (!el) return
    if (el.currentTime > 0.05) el.currentTime = 0
    void tryPlay(el).then((ok) => (ok ? setReady(true) : setPosterOnly(true)))
  }, [playVideo, started])

  // Preroll: the hidden next clip starts playing just before the fade (no seek during the fade).
  useEffect(() => {
    if (!playVideo || !preroll) return
    const el = back()
    if (!el) return
    if (el.currentTime > 0.05) el.currentTime = 0
    void tryPlay(el)
  }, [playVideo, preroll])

  // After the swap: keep the visible clip playing, park the hidden layer on the clip after next.
  useEffect(() => {
    if (!playVideo || incoming !== null) return
    const el = back()
    if (el && !el.paused) el.pause()
    if (started) void tryPlay(front())
  }, [playVideo, index, incoming])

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
        onLoadedData: () => setReady(true),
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
