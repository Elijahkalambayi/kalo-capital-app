import { createElement, useEffect, useRef, useState } from 'react'
import { Animated, Image, StyleSheet, View } from 'react-native'
import { useReducedMotion } from '@/lib/reducedMotion'
import { assetUri } from '@/welcome/assetUri'
import { WELCOME_CLIPS } from '@/welcome/clips'
import { useClipCycle } from '@/welcome/useClipCycle'

type VideoEl = {
  muted: boolean
  defaultMuted: boolean
  playsInline: boolean
  loop: boolean
  play: () => Promise<void>
  pause: () => void
  currentTime: number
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

/**
 * Web welcome background: muted HTML video layers that crossfade through WELCOME_CLIPS.
 * Shows the matching poster while a clip loads, and cycles posters if autoplay is blocked.
 */
export function WelcomeVideo() {
  const reduced = useReducedMotion()
  const clips = WELCOME_CLIPS
  const [posterOnly, setPosterOnly] = useState(false)
  const [ready, setReady] = useState(false)
  const playVideo = !reduced && !posterOnly
  const { index, incoming, fade, nextIndex } = useClipCycle(clips.length > 1)
  const aRef = useRef<VideoEl | null>(null)
  const bRef = useRef<VideoEl | null>(null)

  const current = clips[index] ?? clips[0]
  const next = clips[incoming ?? nextIndex] ?? current
  const aFront = index % 2 === 0
  const aClip = aFront ? current : next
  const bClip = aFront ? next : current

  const tryPlay = async (el: VideoEl | null) => {
    if (!el) return false
    arm(el)
    try {
      await el.play()
      return true
    } catch {
      return false
    }
  }

  useEffect(() => {
    if (!playVideo) return
    const front = aFront ? aRef.current : bRef.current
    const back = aFront ? bRef.current : aRef.current
    if (incoming !== null) {
      if (back) back.currentTime = 0
      void tryPlay(back)
    } else {
      back?.pause()
    }
    void tryPlay(front).then((ok) => {
      if (!ok) setPosterOnly(true)
      else setReady(true)
    })
  }, [aFront, incoming, playVideo])

  if (!current || !aClip || !bClip) return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />

  const aOpacity =
    incoming !== null && aFront ? fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : incoming !== null && !aFront ? fade : aFront ? 1 : 0
  const bOpacity =
    incoming !== null && !aFront ? fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : incoming !== null && aFront ? fade : !aFront ? 1 : 0

  return (
    <View testID="welcome-video" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} pointerEvents="none">
      <Image source={current.poster} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      {playVideo ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: aOpacity }]}>
          {createElement('video', {
            ref: (node: VideoEl | null) => {
              aRef.current = node
              arm(node)
            },
            src: assetUri(aClip.video),
            poster: assetUri(aClip.poster),
            muted: true,
            autoPlay: aFront,
            playsInline: true,
            loop: true,
            preload: 'auto',
            controls: false,
            style: videoFill,
            onLoadedData: () => setReady(true),
          })}
        </Animated.View>
      ) : null}
      {playVideo ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: bOpacity }]}>
          {createElement('video', {
            ref: (node: VideoEl | null) => {
              bRef.current = node
              arm(node)
            },
            src: assetUri(bClip.video),
            poster: assetUri(bClip.poster),
            muted: true,
            autoPlay: !aFront,
            playsInline: true,
            loop: true,
            preload: 'auto',
            controls: false,
            style: videoFill,
          })}
        </Animated.View>
      ) : null}
      {!ready && playVideo ? <Image source={current.poster} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : null}
    </View>
  )
}
