import { useIsFetching, useIsMutating, onlineManager } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Animated, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PROTOTYPE_BANNER } from '@/lib/config'
import { useColors, useTheme } from '@/theme/ThemeProvider'
import { F, R, S } from '@/theme/tokens'
import { LanguageButton } from './LanguagePicker'
import { tr, tx } from '@/i18n'
import { Icon } from './Icon'
import { T } from './Text'

/** Mandatory disclosure. Rendered once, above every route, so no screen can omit it. */
export function PrototypeBanner() {
  const insets = useSafeAreaInsets()
  const C = useColors()
  return (
    <View
      testID="prototype-banner"
      accessibilityRole="summary"
      style={{
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        paddingHorizontal: S.lg,
        paddingBottom: 7,
        paddingTop: insets.top + 6,
        backgroundColor: C.bannerBg,
        borderBottomWidth: 1,
        borderBottomColor: C.bannerBd,
      }}
    >
      <Icon name="info" size={14} color={C.warn} />
      <T style={{ flex: 1, fontFamily: F.medium, fontSize: 11.5, lineHeight: 15.5, color: C.bannerFg }}>{tr(PROTOTYPE_BANNER)}</T>
      <LanguageButton testID="language-button-banner" />
    </View>
  )
}

/** Single source of truth: React Query's onlineManager (wired to NetInfo / browser events in queryClient.ts). */
function useOnline() {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
    () => true,
  )
}

export function OfflineBanner() {
  const online = useOnline()
  const pending = useIsMutating()
  const C = useColors()
  if (online) return null
  return (
    <View
      testID="offline-banner"
      accessibilityRole="alert"
      style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: S.lg, paddingVertical: 8, backgroundColor: C.warn }}
    >
      <Icon name="globe" size={14} color={C.ink} />
      <T style={{ fontFamily: F.medium, fontSize: 12.5, color: C.ink, flex: 1 }}>
        {' '}
        {tr('You’re offline.')} {pending ? tr('We’ll send your request when you reconnect.') : tr('Showing your last known balances.')}
      </T>
    </View>
  )
}

/** A thin top progress hairline while any request is in flight. */
export function ActivityLine() {
  const busy = useIsFetching() + useIsMutating() > 0
  const a = useRef(new Animated.Value(0)).current
  const C = useColors()
  useEffect(() => {
    if (!busy) return
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1100, useNativeDriver: Platform.OS !== 'web' }))
    loop.start()
    return () => {
      loop.stop()
      a.setValue(0)
    }
  }, [busy, a])
  if (!busy) return <View style={{ height: 2 }} />
  return (
    <View style={{ height: 2, overflow: 'hidden', backgroundColor: 'transparent' }}>
      <Animated.View
        style={{
          height: 2,
          width: '40%',
          backgroundColor: C.accentHi,
          transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [-200, 500] }) }],
        }}
      />
    </View>
  )
}

// ------------------------------------------------------------------- toast ---
type ToastTone = 'good' | 'bad' | 'info'
const ToastCtx = createContext<(msg: string, tone?: ToastTone) => void>(() => undefined)
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; tone: ToastTone; id: number } | null>(null)
  const y = useRef(new Animated.Value(0)).current
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const C = useColors()
  const show = useCallback(
    (msg: string, tone: ToastTone = 'good') => {
      if (timer.current) clearTimeout(timer.current)
      setToast({ msg, tone, id: Date.now() })
      Animated.spring(y, { toValue: 1, useNativeDriver: Platform.OS !== 'web' }).start()
      timer.current = setTimeout(
        () => Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start(() => setToast(null)),
        3600,
      )
    },
    [y],
  )
  const insets = useSafeAreaInsets()
  const color = toast?.tone === 'bad' ? C.danger : toast?.tone === 'info' ? C.onDark2 : C.accentHi
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: S.lg,
            right: S.lg,
            alignItems: 'center',
            bottom: insets.bottom + 108,
            opacity: y,
            transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
          }}
        >
          <Pressable
            testID="toast"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            onPress={() => y.setValue(0)}
            style={{
              flexDirection: 'row',
              gap: 10,
              alignItems: 'center',
              maxWidth: 420,
              width: '100%',
              minHeight: 52,
              paddingHorizontal: S.lg,
              borderRadius: R.md,
              backgroundColor: C.toastBg,
              borderWidth: 1,
              borderColor: C.line2,
              shadowColor: C.shadow,
              shadowOpacity: 0.18,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 12 },
            }}
          >
            <Icon name={toast.tone === 'bad' ? 'alert' : toast.tone === 'info' ? 'info' : 'check'} size={18} color={color} />
            <T style={{ fontFamily: F.medium, fontSize: 14.5, color: C.onDark, flex: 1 }}>{tx(toast.msg)}</T>
          </Pressable>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  )
}

// -------------------------------------------------------------- phone frame ---
/**
 * Web only: on wide viewports the app renders inside the same device bezel as
 * the landing page hero (145° graphite gradient, 9:19.2, rounded screen). On
 * phones and native it is a no-op.
 */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions()
  const C = useColors()
  const { mode } = useTheme()
  if (Platform.OS !== 'web' || width < 640) return <View style={{ flex: 1, backgroundColor: C.ink }}>{children}</View>
  const h = Math.min(height - 64, 880)
  const w = Math.round(h * (9 / 19.2))
  const pad = Math.max(8, w * 0.024)
  const deskColors = mode === 'dark' ? (['#141413', '#0c0c0b'] as const) : (['#f7f7f4', '#ecece8'] as const)
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.desk }}>
      <LinearGradient colors={[...deskColors]} style={StyleSheet.absoluteFill} />
      <View
        style={{
          position: 'absolute',
          width: 620,
          height: 620,
          borderRadius: 310,
          backgroundColor: mode === 'dark' ? 'rgba(47,143,110,0.10)' : 'rgba(29,106,80,0.08)',
          top: '12%',
        }}
      />
      <View
        testID="phone-frame"
        style={{
          width: w,
          height: h,
          borderRadius: w / 7.2,
          padding: pad,
          shadowColor: C.shadow,
          shadowOpacity: 0.28,
          shadowRadius: 40,
          shadowOffset: { width: 0, height: 24 },
        }}
      >
        <LinearGradient
          colors={['#5b5b57', '#2a2a28', '#1a1a19', '#2c2c2a', '#63635e']}
          locations={[0, 0.18, 0.5, 0.82, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: w / 7.2 }]}
        />
        <View style={{ flex: 1, borderRadius: w / 7.2 - pad, overflow: 'hidden', backgroundColor: C.frameInner }}>{children}</View>
      </View>
      <T v="fine" style={{ marginTop: 18, color: C.onDark3 }}>
        {' '}
        {tr('Kalō Capital · demo · test money only')}{' '}
      </T>
    </View>
  )
}
