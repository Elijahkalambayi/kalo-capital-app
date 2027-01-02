import { useVideoPlayer, VideoView } from 'expo-video'
import { useEffect, useState } from 'react'
import { Animated, Image, StyleSheet, View } from 'react-native'
import { useReducedMotion } from '@/lib/reducedMotion'
import { WELCOME_CLIPS } from '@/welcome/clips'
import { useClipCycle } from '@/welcome/useClipCycle'

function setupPlayer(player: { loop: boolean; muted: boolean }) {
  player.loop = true
  player.muted = true
}

/**
 * Native welcome background: two expo-video players crossfade through WELCOME_CLIPS.
 * Posters cover the frame until the first frame is ready, and replace video when motion is reduced.
 */
export function WelcomeVideo() {
  const reduced = useReducedMotion()
  const clips = WELCOME_CLIPS
  const playVideo = !reduced && clips.length > 0
  const { index, incoming, fade, nextIndex } = useClipCycle(clips.length > 1)
  const [ready, setReady] = useState(false)

  const current = clips[index] ?? clips[0]
  const next = clips[incoming ?? nextIndex] ?? current
  const aFront = index % 2 === 0
  const aClip = aFront ? current : next
  const bClip = aFront ? next : current

  const playerA = useVideoPlayer(aClip?.video ?? null, setupPlayer)
  const playerB = useVideoPlayer(bClip?.video ?? null, setupPlayer)

  useEffect(() => {
    if (aClip) playerA.replace(aClip.video)
  }, [aClip, playerA])

  useEffect(() => {
    if (bClip) playerB.replace(bClip.video)
  }, [bClip, playerB])

  useEffect(() => {
    if (!playVideo) {
      playerA.pause()
      playerB.pause()
      return
    }
    const front = aFront ? playerA : playerB
    const back = aFront ? playerB : playerA
    front.muted = true
    back.muted = true
    front.loop = true
    back.loop = true
    if (incoming !== null) {
      back.currentTime = 0
      back.play()
    } else {
      back.pause()
    }
    front.play()
  }, [aFront, incoming, playVideo, playerA, playerB])

  if (!current) return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />

  const aOpacity =
    incoming !== null && aFront ? fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : incoming !== null && !aFront ? fade : aFront ? 1 : 0
  const bOpacity =
    incoming !== null && !aFront ? fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : incoming !== null && aFront ? fade : !aFront ? 1 : 0

  return (
    <View testID="welcome-video" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} pointerEvents="none">
      <Image source={current.poster} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      {playVideo ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: aOpacity }]}>
          <VideoView
            player={playerA}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            nativeControls={false}
            playsInline
            surfaceType="textureView"
            onFirstFrameRender={() => setReady(true)}
          />
        </Animated.View>
      ) : null}
      {playVideo ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: bOpacity }]}>
          <VideoView player={playerB} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} playsInline surfaceType="textureView" />
        </Animated.View>
      ) : null}
      {!ready && playVideo ? <Image source={current.poster} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : null}
    </View>
  )
}
