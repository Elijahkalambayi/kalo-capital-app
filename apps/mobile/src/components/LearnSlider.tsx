import { useState } from 'react'
import { View } from 'react-native'
import { useColors } from '@/theme/ThemeProvider'
import { R } from '@/theme/tokens'
import { T } from './Text'

/** Tap-or-drag track. Chips next to it stay the reliable path for tests and accessibility. */
export function LearnSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  testID,
  label,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (n: number) => void
  testID?: string
  label: string
}) {
  const C = useColors()
  const [width, setWidth] = useState(1)
  const span = Math.max(1, max - min)
  const pct = Math.max(0, Math.min(1, (value - min) / span))

  const setFromX = (x: number) => {
    const t = Math.max(0, Math.min(1, x / width))
    const raw = min + t * span
    const snapped = Math.round(raw / step) * step
    onChange(Math.max(min, Math.min(max, snapped)))
  }

  return (
    <View style={{ gap: 8 }}>
      <View
        testID={testID}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => setFromX(e.nativeEvent.locationX)}
        onResponderMove={(e) => setFromX(e.nativeEvent.locationX)}
        style={{ height: 48, justifyContent: 'center' }}
      >
        <View style={{ height: 8, borderRadius: R.pill, backgroundColor: C.track, overflow: 'hidden' }}>
          <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: C.accentHi }} />
        </View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: `${pct * 100}%`,
            marginLeft: -12,
            width: 24,
            height: 24,
            borderRadius: 12,
            backgroundColor: C.paper,
            borderWidth: 2,
            borderColor: C.accent,
          }}
        />
      </View>
      <T v="fine">{label}</T>
    </View>
  )
}
