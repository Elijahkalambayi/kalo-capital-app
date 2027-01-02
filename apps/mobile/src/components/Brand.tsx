import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient as SvgLinear, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg'
import paths from '@/theme/logoPaths.json'
import { useColors, useTheme } from '@/theme/ThemeProvider'
import { F } from '@/theme/tokens'
import { T } from './Text'
import { tr } from '@/i18n'

/** Kalō / CAPITAL wordmark — the exact outlined paths used on the landing page. */
export function Logo({ height = 30, color }: { height?: number; color?: string }) {
  const C = useColors()
  const fill = color ?? C.onDark
  const [, , w, h] = paths.viewBox.split(' ').map(Number)
  return (
    <Svg viewBox={paths.viewBox} height={height} width={(height * w) / h} fill={fill} accessibilityLabel={tr('Kalō Capital')}>
      <Path d={paths.kalo} />
      <Path d={paths.capital} />
    </Svg>
  )
}

/** Soft page backdrop. Dark keeps the grid and glow; light stays clean white. */
export function Backdrop() {
  const C = useColors()
  const { mode } = useTheme()
  if (mode === 'light') {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: C.ink }]} pointerEvents="none" />
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <Pattern id="grid" width={72} height={72} patternUnits="userSpaceOnUse">
            <Path d="M72 0H0V72" fill="none" stroke="rgba(245,245,242,0.035)" strokeWidth={1} />
          </Pattern>
          <RadialGradient id="glowA" cx="85%" cy="4%" rx="75%" ry="38%" fx="85%" fy="4%">
            <Stop offset="0" stopColor="#6cc5a0" stopOpacity={0.16} />
            <Stop offset="1" stopColor="#6cc5a0" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="glowB" cx="0%" cy="100%" rx="70%" ry="35%" fx="0%" fy="100%">
            <Stop offset="0" stopColor="#f5f5f2" stopOpacity={0.06} />
            <Stop offset="1" stopColor="#f5f5f2" stopOpacity={0} />
          </RadialGradient>
          <SvgLinear id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={C.ink} stopOpacity={0} />
            <Stop offset="1" stopColor={C.ink} stopOpacity={1} />
          </SvgLinear>
        </Defs>
        <Rect width="100%" height="100%" fill={C.ink} />
        <Rect width="100%" height="55%" fill="url(#grid)" />
        <Rect y="25%" width="100%" height="30%" fill="url(#fade)" />
        <Rect width="100%" height="100%" fill="url(#glowA)" />
        <Rect width="100%" height="100%" fill="url(#glowB)" />
      </Svg>
    </View>
  )
}

/** Landing status pill with a pulsing accent dot. */
export function StatusPill({ children }: { children: string }) {
  const C = useColors()
  const a = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [a])
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        alignSelf: 'flex-start',
        paddingVertical: 7,
        paddingHorizontal: 14,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: C.line2,
        backgroundColor: C.ghost,
      }}
    >
      <View style={{ width: 8, height: 8, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          style={{
            position: 'absolute',
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: C.accentHi,
            opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
            transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
          }}
        />
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.accentHi }} />
      </View>
      <T v="small" style={{ color: C.onDark2 }}>
        {children}
      </T>
    </View>
  )
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

/** Circular 0–100 Kalo score gauge (same design as the landing ScoreRing: ticks, track, gradient arc). */
export function ScoreRing({
  value,
  size = 180,
  stroke = 10,
  sub = tr('out of 100'),
  testID = 'score-ring',
}: {
  value: number
  size?: number
  stroke?: number
  sub?: string
  testID?: string
}) {
  const C = useColors()
  const r = (size - stroke) / 2 - 8
  const c = 2 * Math.PI * r
  const cx = size / 2
  const prog = useRef(new Animated.Value(0)).current
  const [shown, setShown] = useState(0)
  useEffect(() => {
    Animated.timing(prog, { toValue: value, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start()
    const id = prog.addListener(({ value: v }) => setShown(Math.round(v)))
    return () => prog.removeListener(id)
  }, [value, prog])
  const offset = prog.interpolate({ inputRange: [0, 100], outputRange: [c, 0] })
  return (
    <View style={{ width: size, height: size }} testID={testID} accessibilityLabel={tr('Kalo score: {{1}} out of 100', { '1': value })}>
      <Svg width={size} height={size}>
        <Defs>
          <SvgLinear id="ringG" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={C.accentHi} />
            <Stop offset="1" stopColor={C.accent} />
          </SvgLinear>
        </Defs>
        {Array.from({ length: 60 }).map((_, i) => {
          const ang = (i / 60) * Math.PI * 2 - Math.PI / 2
          const r1 = size / 2 - 2
          const r2 = size / 2 - (i % 5 === 0 ? 7 : 5)
          const on = i / 60 < shown / 100
          return (
            <Line
              key={i}
              x1={cx + Math.cos(ang) * r1}
              y1={cx + Math.sin(ang) * r1}
              x2={cx + Math.cos(ang) * r2}
              y2={cx + Math.sin(ang) * r2}
              stroke={on ? C.accentHi : C.line2}
              strokeWidth={1}
            />
          )
        })}
        <Circle cx={cx} cy={cx} r={r} stroke={C.track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={cx}
          cy={cx}
          r={r}
          stroke="url(#ringG)"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${cx} ${cx})`}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
        <T
          testID="score-value"
          style={{
            fontFamily: F.medium,
            fontSize: size * 0.22,
            lineHeight: size * 0.26,
            letterSpacing: -size * 0.22 * 0.04,
            color: C.onDark,
            fontVariant: ['tabular-nums'],
          }}
        >
          {String(value)}
        </T>
        <T v="small" style={{ color: C.onDark3 }}>
          {sub}
        </T>
      </View>
    </View>
  )
}

export function MiniRing({ value, size = 48 }: { value: number; size?: number }) {
  const C = useColors()
  const r = 18
  const c = 2 * Math.PI * r
  return (
    <View style={{ width: size, height: size }}>
      <Svg viewBox="0 0 44 44" width={size} height={size}>
        <Circle cx="22" cy="22" r={r} fill="none" stroke={C.line2} strokeWidth={3.5} />
        <Circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke={C.accentHi}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} 200`}
          transform="rotate(-90 22 22)"
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <T style={{ fontFamily: F.semibold, fontSize: 13, color: C.onDark }}>{String(value)}</T>
      </View>
    </View>
  )
}
