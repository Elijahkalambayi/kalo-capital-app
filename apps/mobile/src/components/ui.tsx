/**
 * Kalō UI kit: cards, pill buttons and form styles rebuilt with React Native
 * primitives. Colours come from the active light or dark theme. Every pressable
 * is at least TAP (48) high.
 */
import { LinearGradient } from 'expo-linear-gradient'
import * as Haptics from 'expo-haptics'
import { forwardRef, useEffect, useRef, type ComponentRef, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native'
import { useColors, useTheme } from '@/theme/ThemeProvider'
import { F, R, S, TAP, type ThemeColors } from '@/theme/tokens'
import { Icon, type IconName } from './Icon'
import { T } from './Text'
import { Backdrop } from './Brand'
import { tr, tx } from '@/i18n'

export const tap = () => {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined)
}

function kit(C: ThemeColors) {
  return StyleSheet.create({
    glass: {
      borderRadius: R.lg,
      borderWidth: 1,
      borderColor: C.line,
      overflow: 'hidden',
      backgroundColor: C.card,
      shadowColor: C.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
    },
    glassHi: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: C.glassTop },
    btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: R.pill, borderWidth: 1 },
    btnLightShadow: { shadowColor: C.shadow, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
    tile: {
      flex: 1,
      minHeight: 84,
      borderRadius: R.md,
      borderWidth: 1,
      borderColor: C.line2,
      backgroundColor: C.ghost,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: S.md,
    },
    tileIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: C.overlay,
      borderWidth: 1,
      borderColor: C.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chip: {
      minHeight: TAP,
      paddingHorizontal: S.lg,
      paddingVertical: 10,
      borderRadius: R.md,
      borderWidth: 1,
      borderColor: C.line2,
      backgroundColor: C.ghost,
      justifyContent: 'center',
      gap: 2,
    },
    chipOn: { backgroundColor: C.paper, borderColor: C.paper },
    seg: { flexDirection: 'row', padding: 4, borderRadius: R.pill, borderWidth: 1, borderColor: C.line2, backgroundColor: C.ghost },
    segItem: { flex: 1, minHeight: 44, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' },
    segOn: { backgroundColor: C.paper },
    switch: { width: 50, height: 30, borderRadius: 15, borderWidth: 1, borderColor: C.line2, backgroundColor: C.track, padding: 3 },
    knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: C.onDark2 },
    box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: C.g400, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    input: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 54,
      paddingHorizontal: S.lg,
      borderRadius: R.md,
      borderWidth: 1,
      borderColor: C.line2,
      backgroundColor: C.ghost,
    },
    inputText: { flex: 1, minHeight: 52, fontFamily: F.regular, fontSize: 16.5, color: C.onDark },
    err: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.danger },
    errIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.ghost,
      borderWidth: 1,
      borderColor: C.line2,
    },
  })
}

// ------------------------------------------------------------------ layout ---
export function Screen({
  children,
  refreshing,
  onRefresh,
  testID,
  padTop = true,
}: {
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  testID?: string
  padTop?: boolean
}) {
  const C = useColors()
  return (
    <View style={{ flex: 1, backgroundColor: C.ink }} testID={testID}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingTop: padTop ? S.lg : 0, paddingBottom: 48, gap: S.lg }}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.accentHi} /> : undefined}
      >
        {children}
      </ScrollView>
    </View>
  )
}

/** Card used across the app: solid surface, hairline border, inner top highlight. */
export function Glass({ children, style, testID, pad = S.xl }: { children: ReactNode; style?: ViewStyle; testID?: string; pad?: number }) {
  const C = useColors()
  const { mode } = useTheme()
  const st = kit(C)
  return (
    <View style={[st.glass, style]} testID={testID}>
      {mode === 'dark' ? <LinearGradient colors={[C.glassTop, C.glassBottom]} style={StyleSheet.absoluteFill} /> : null}
      <View style={st.glassHi} />
      <View style={{ padding: pad, gap: S.md }}>{children}</View>
    </View>
  )
}

export function Row({ children, style, gap = S.md }: { children: ReactNode; style?: ViewStyle; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
}

export function Divider() {
  const C = useColors()
  return <View style={{ height: 1, backgroundColor: C.line }} />
}

export function SectionTitle({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <View style={{ gap: 4, flex: 1 }}>
        {eyebrow ? <T v="eyebrow">{tx(eyebrow)}</T> : null}
        <T v="h2">{tx(title)}</T>
      </View>
      {right}
    </Row>
  )
}

export function KV({ k, v, strong, testID }: { k: string; v: string; strong?: boolean; testID?: string }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T v="muted">{tx(k)}</T>
      <T v="num" testID={testID} style={strong ? { fontFamily: F.semibold } : { fontSize: 15 }}>
        {tx(v)}
      </T>
    </Row>
  )
}

export function Progress({ value, tone, height = 6 }: { value: number; tone?: string; height?: number }) {
  const C = useColors()
  const w = Math.max(0, Math.min(1, value))
  return (
    <View style={{ height, borderRadius: height, backgroundColor: C.track, overflow: 'hidden' }}>
      <View style={{ width: `${w * 100}%`, height: '100%', borderRadius: height, backgroundColor: tone ?? C.accentHi }} />
    </View>
  )
}

export function Tag({ children, tone = 'neutral' }: { children: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const C = useColors()
  const map = {
    neutral: { bg: C.ghost, fg: C.onDark2, bd: C.line2 },
    good: { bg: C.accentBg, fg: C.accentHi, bd: C.line2 },
    warn: { bg: C.warnBg, fg: C.warn, bd: C.line2 },
    bad: { bg: C.dangerBg, fg: C.danger, bd: C.line2 },
  }[tone]
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: R.pill,
        backgroundColor: map.bg,
        borderWidth: 1,
        borderColor: map.bd,
        alignSelf: 'flex-start',
      }}
    >
      <T style={{ fontFamily: F.medium, fontSize: 12, lineHeight: 16, color: map.fg }}>{tx(children)}</T>
    </View>
  )
}

// ----------------------------------------------------------------- buttons ---
type BtnVariant = 'light' | 'ghost' | 'dark' | 'danger'
export function Button({
  label,
  onPress,
  variant = 'light',
  icon,
  loading,
  disabled,
  testID,
  small,
  style,
  accessibilityHint,
}: {
  label: string
  onPress: () => void
  variant?: BtnVariant
  icon?: IconName
  loading?: boolean
  disabled?: boolean
  testID?: string
  small?: boolean
  style?: ViewStyle
  accessibilityHint?: string
}) {
  const C = useColors()
  const st = kit(C)
  const v = {
    light: { bg: C.paper, fg: C.ink, bd: 'transparent' },
    ghost: { bg: C.ghost, fg: C.onDark, bd: C.line2 },
    dark: { bg: C.ink3, fg: C.onDark, bd: C.line },
    danger: { bg: C.dangerBg, fg: C.danger, bd: C.line2 },
  }[variant]
  const off = disabled || loading
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={() => {
        tap()
        onPress()
      }}
      style={({ pressed }) => [
        st.btn,
        { minHeight: small ? 40 : TAP + 4, paddingHorizontal: small ? 16 : 22, backgroundColor: v.bg, borderColor: v.bd, opacity: disabled ? 0.45 : 1 },
        variant === 'light' && st.btnLightShadow,
        pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 },
        style,
      ]}
      hitSlop={small ? 4 : 0}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : null}
      <T style={{ fontFamily: F.semibold, fontSize: small ? 14 : 15.5, color: v.fg, letterSpacing: -0.15 }}>{tx(label)}</T>
      {icon && !loading ? <Icon name={icon} size={18} color={v.fg} /> : null}
    </Pressable>
  )
}

/** Square-ish action tile (Deposit / Withdraw / Invest on the dashboard). */
export function ActionTile({
  label,
  icon,
  onPress,
  testID,
  disabled,
}: {
  label: string
  icon: IconName
  onPress: () => void
  testID?: string
  disabled?: boolean
}) {
  const C = useColors()
  const st = kit(C)
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        tap()
        onPress()
      }}
      style={({ pressed }) => [st.tile, pressed && { backgroundColor: C.overlay }, disabled && { opacity: 0.45 }]}
    >
      <View style={st.tileIcon}>
        <Icon name={icon} size={20} color={C.onDark} />
      </View>
      <T v="label" style={{ color: C.onDark, textAlign: 'center' }}>
        {tx(label)}
      </T>
    </Pressable>
  )
}

export function Chip({
  label,
  selected,
  onPress,
  testID,
  sub,
  multi,
}: {
  label: string
  selected?: boolean
  onPress: () => void
  testID?: string
  sub?: string
  multi?: boolean
}) {
  const C = useColors()
  const st = kit(C)
  return (
    <Pressable
      testID={testID}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: !!selected } : { selected: !!selected }}
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      onPress={() => {
        tap()
        onPress()
      }}
      style={({ pressed }) => [st.chip, selected && st.chipOn, pressed && { opacity: 0.85 }]}
    >
      <T style={{ fontFamily: F.medium, fontSize: 14.5, color: selected ? C.ink : C.onDark }}>{tx(label)}</T>
      {sub ? <T style={{ fontSize: 12.5, lineHeight: 17, color: selected ? C.ink : C.onDark3 }}>{tx(sub)}</T> : null}
    </Pressable>
  )
}

export function Segmented<K extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { key: K; label: string }[]
  value: K
  onChange: (k: K) => void
  testID?: string
}) {
  const C = useColors()
  const st = kit(C)
  return (
    <View style={st.seg} testID={testID} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable
          key={o.key}
          testID={`${testID}-${o.key}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.key }}
          onPress={() => {
            tap()
            onChange(o.key)
          }}
          style={[st.segItem, value === o.key && st.segOn]}
        >
          <T style={{ fontFamily: F.medium, fontSize: 14.5, color: value === o.key ? C.ink : C.onDark2 }}>{tx(o.label)}</T>
        </Pressable>
      ))}
    </View>
  )
}

export function Toggle({
  label,
  detail,
  value,
  onChange,
  testID,
  disabled,
}: {
  label: string
  detail?: string
  value: boolean
  onChange: (v: boolean) => void
  testID?: string
  disabled?: boolean
}) {
  const C = useColors()
  const st = kit(C)
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        tap()
        onChange(!value)
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: TAP, opacity: disabled ? 0.5 : 1 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3" style={{ fontSize: 15.5 }}>
          {tx(label)}
        </T>
        {detail ? <T v="small">{tx(detail)}</T> : null}
      </View>
      <View style={[st.switch, value && { backgroundColor: C.accent, borderColor: C.accent }]}>
        <View style={[st.knob, value && { transform: [{ translateX: 20 }], backgroundColor: C.white }]} />
      </View>
    </Pressable>
  )
}

export function Checkbox({
  label,
  value,
  onChange,
  testID,
  error,
}: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
  testID?: string
  error?: string
}) {
  const C = useColors()
  const st = kit(C)
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: value }}
        accessibilityLabel={label}
        onPress={() => {
          tap()
          onChange(!value)
        }}
        style={{ flexDirection: 'row', gap: S.md, alignItems: 'flex-start', minHeight: TAP, paddingVertical: 4 }}
      >
        <View style={[st.box, value && { backgroundColor: C.accentHi, borderColor: C.accentHi }, !!error && { borderColor: C.danger }]}>
          {value ? <Icon name="check" size={16} color={C.ink} /> : null}
        </View>
        <T v="muted" style={{ flex: 1 }}>
          {tx(label)}
        </T>
      </Pressable>
      {error ? <T style={st.err}>{tx(error)}</T> : null}
    </View>
  )
}

// ------------------------------------------------------------------- forms ---
export type InputRef = ComponentRef<typeof TextInput>

export const Field = forwardRef<InputRef, TextInputProps & { label: string; error?: string; hint?: string; prefix?: string }>(function Field(
  { label, error, hint, prefix, style, ...rest },
  ref,
) {
  const C = useColors()
  const st = kit(C)
  return (
    <View style={{ gap: 7 }}>
      <T v="label">{tx(label)}</T>
      <View style={[st.input, !!error && { borderColor: C.danger }]}>
        {prefix ? <T style={{ fontFamily: F.medium, fontSize: 17, color: C.onDark2 }}>{prefix}</T> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={C.onDark3}
          selectionColor={C.accentHi}
          accessibilityLabel={label}
          style={[st.inputText, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object), style]}
          {...rest}
        />
      </View>
      {error ? (
        <T style={st.err} accessibilityLiveRegion="polite">
          {tx(error)}
        </T>
      ) : hint ? (
        <T v="fine">{tx(hint)}</T>
      ) : null}
    </View>
  )
})

// ---------------------------------------------------------------- feedback ---
export function Notice({
  tone = 'info',
  title,
  children,
  testID,
  action,
}: {
  tone?: 'info' | 'good' | 'warn' | 'bad'
  title?: string
  children?: ReactNode
  testID?: string
  action?: ReactNode
}) {
  const C = useColors()
  const map = {
    info: { bg: C.ghost, bd: C.line2, fg: C.onDark2, icon: 'info' as IconName },
    good: { bg: C.accentBg, bd: C.line2, fg: C.accentHi, icon: 'check' as IconName },
    warn: { bg: C.warnBg, bd: C.line2, fg: C.warn, icon: 'alert' as IconName },
    bad: { bg: C.dangerBg, bd: C.line2, fg: C.danger, icon: 'alert' as IconName },
  }[tone]
  return (
    <View
      testID={testID}
      accessibilityRole={tone === 'bad' ? 'alert' : undefined}
      style={{ flexDirection: 'row', gap: S.md, padding: S.lg, borderRadius: R.md, backgroundColor: map.bg, borderWidth: 1, borderColor: map.bd }}
    >
      <Icon name={map.icon} size={18} color={map.fg} />
      <View style={{ flex: 1, gap: 4 }}>
        {title ? <T style={{ fontFamily: F.semibold, fontSize: 14.5, color: map.fg }}>{tx(title)}</T> : null}
        {typeof children === 'string' ? (
          <T v="muted" style={{ fontSize: 14 }}>
            {tx(children)}
          </T>
        ) : (
          children
        )}
        {action}
      </View>
    </View>
  )
}

/** Shimmering placeholder blocks while the first load is in flight. */
export function Skeleton({ height = 18, width = '100%', radius = 8 }: { height?: number; width?: number | `${number}%`; radius?: number }) {
  const C = useColors()
  const a = useRef(new Animated.Value(0.4)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 0.9, duration: 700, useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [a])
  return <Animated.View style={{ height, width, borderRadius: radius, backgroundColor: C.track, opacity: a }} />
}

export function LoadingScreen({ label = tr('Loading your account…') }: { label?: string }) {
  return (
    <Screen testID="loading">
      <View accessibilityLabel={label} accessibilityRole="progressbar" style={{ gap: S.lg }}>
        <Skeleton height={14} width="40%" />
        <Skeleton height={36} width="70%" />
        <Glass>
          <Skeleton height={16} width="30%" />
          <Skeleton height={44} width="60%" />
          <Row>
            <Skeleton height={48} width="30%" radius={16} />
            <Skeleton height={48} width="30%" radius={16} />
            <Skeleton height={48} width="30%" radius={16} />
          </Row>
        </Glass>
        <Glass>
          <Skeleton height={120} />
        </Glass>
        <T v="small" style={{ textAlign: 'center' }}>
          {tx(label)}
        </T>
      </View>
    </Screen>
  )
}

export function ErrorState({ error, onRetry, title = tr('We couldn’t load this') }: { error: unknown; onRetry?: () => void; title?: string }) {
  const C = useColors()
  const st = kit(C)
  const offline = (error as { offline?: boolean })?.offline
  const msg = (error as { message?: string })?.message ?? tr('Something went wrong.')
  return (
    <Screen testID="error-state">
      <Glass>
        <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.lg }}>
          <View style={st.errIcon}>
            <Icon name={offline ? 'globe' : 'alert'} size={26} color={offline ? C.warn : C.danger} />
          </View>
          <T v="h2" style={{ textAlign: 'center' }}>
            {offline ? tr('Can’t reach Kalo') : title}
          </T>
          <T v="muted" style={{ textAlign: 'center' }}>
            {offline
              ? tr('You might be offline, or the Kalo API isn’t running yet. Your money is safe: nothing changes until the server confirms it.')
              : tx(msg)}
          </T>
          {onRetry ? <Button testID="retry" label={tr('Try again')} icon="repeat" onPress={onRetry} style={{ alignSelf: 'stretch', marginTop: S.sm }} /> : null}
        </View>
      </Glass>
    </Screen>
  )
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  const C = useColors()
  const st = kit(C)
  return (
    <View style={{ alignItems: 'center', gap: S.sm, paddingVertical: S.xl }}>
      <View style={st.tileIcon}>
        <Icon name={icon} size={20} color={C.onDark2} />
      </View>
      <T v="h3">{tx(title)}</T>
      <T v="muted" style={{ textAlign: 'center' }}>
        {tx(body)}
      </T>
      {action}
    </View>
  )
}

/** Small labelled helper under a heading. */
export function Helper({ children }: { children: ReactNode }) {
  return (
    <T v="small" style={{ marginTop: -4 }}>
      {children}
    </T>
  )
}
