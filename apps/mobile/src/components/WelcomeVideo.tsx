import { useVideoPlayer, VideoView } from 'expo-video'
import { useCallback, useEffect, useState } from 'react'
import { Animated, Image, StyleSheet, View } from 'react-native'
import { useReducedMotion } from '@/lib/reducedMotion'
import { WELCOME_CLIPS } from '@/welcome/clips'
import { useClipCycle } from '@/welcome/useClipCycle'

function setupPlayer(player: { loop: boolean; muted: boolean }) {
  player.loop = true
  player.muted = true
}

/**
 * Native welcome background: two persistent expo-video players (A/B) crossfade through
 * WELCOME_CLIPS. The hidden player always holds the next clip, parked on its first frame,
 * and starts playing just before the crossfade (preroll), so the fade never waits on a seek.
 * The visible player's source is only replaced after it has faded out. Scenes are fitted to
 * each clip's length (useClipCycle). Posters cover the frame until the first frame renders,
 * and replace video when motion is reduced.
 */
export function WelcomeVideo() {
  const reduced = useReducedMotion()
  const clips = WELCOME_CLIPS
  const playVideo = !reduced && clips.length > 0
  const [ready, setReady] = useState(false)

  // Players are created once; sources are swapped below, only on the hidden player.
  const playerA = useVideoPlayer(clips[0]?.video ?? null, setupPlayer)
  const playerB = useVideoPlayer(clips[1]?.video ?? clips[0]?.video ?? null, setupPlayer)

  const getDurationMs = useCallback(
    (i: number) => {
      const p = i % 2 === 0 ? playerA : playerB
      return p.duration > 0 ? p.duration * 1000 : undefined
    },
    [playerA, playerB],
  )
  const { index, incoming, preroll, started, fade, nextIndex } = useClipCycle(clips.length > 1, playVideo ? getDurationMs : undefined)

  const current = clips[index] ?? clips[0]
  const next = clips[incoming ?? nextIndex] ?? current
  const aFront = index % 2 === 0
  const aClip = aFront ? current : next
  const bClip = aFront ? next : current

  // Load the clip after next into whichever player is hidden (never the visible one).
  useEffect(() => {
    if (!aFront && aClip) playerA.replace(aClip.video)
  }, [aFront, aClip, playerA])
  useEffect(() => {
    if (aFront && bClip && index > 0) playerB.replace(bClip.video)
  }, [aFront, bClip, index, playerB])

  useEffect(() => {
    const front = aFront ? playerA : playerB
    const back = aFront ? playerB : playerA
    if (!playVideo) {
      playerA.pause()
      playerB.pause()
      return
    }
    if (!started) return
    if (preroll || incoming !== null) {
      if (preroll && incoming === null) back.currentTime = 0
      back.play()
    } else {
      back.pause()
      back.currentTime = 0
    }
    front.play()
  }, [aFront, incoming, preroll, started, playVideo, playerA, playerB])

  // Opening clip starts from its first frame once the intro has finished.
  useEffect(() => {
    if (!playVideo || !started) return
    playerA.currentTime = 0
    playerA.play()
  }, [playVideo, started, playerA])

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
