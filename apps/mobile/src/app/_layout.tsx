import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter'
import { QueryClientProvider } from '@tanstack/react-query'
import { Stack, usePathname } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ActivityLine, OfflineBanner, PhoneFrame, PrototypeBanner, ToastProvider } from '@/components/chrome'
import { IntroSplash } from '@/components/IntroSplash'
import { LanguageProvider } from '@/components/LanguagePicker'
import { prepareLanguage, useLanguage } from '@/i18n'
import { TermsProvider } from '@/components/TermsBits'
import { LoadingScreen } from '@/components/ui'
import { queryClient } from '@/lib/queryClient'
import { useAppState } from '@/lib/queries'
import { SessionProvider, useSession } from '@/lib/session'
import { ThemeProvider, useColors, useTheme } from '@/theme/ThemeProvider'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  const [languageReady, setLanguageReady] = useState(false)
  useEffect(() => {
    void prepareLanguage().finally(() => setLanguageReady(true))
  }, [])
  const ready = (fontsLoaded || !!fontError) && languageReady
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined)
  }, [ready])
  if (!ready) return <View style={{ flex: 1, backgroundColor: '#000000' }} />
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <ThemedShell />
          </SessionProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

function ThemedShell() {
  const C = useColors()
  const { mode } = useTheme()
  // Re-render the whole tree when the language changes, so every tr() call updates instantly.
  useLanguage()
  const pathname = usePathname()
  const { status } = useSession()
  const [introDone, setIntroDone] = useState(false)
  const onIntroDone = useCallback(() => setIntroDone(true), [])
  // Signed-in Home is also `/`, so only treat that path as the cinematic welcome when signed out.
  const welcome = status === 'signedOut' && (pathname === '/' || pathname === '')
  const cinematic = !introDone || welcome

  return (
    <PhoneFrame>
      <ToastProvider>
        <LanguageProvider>
          <StatusBar style={cinematic || mode === 'dark' ? 'light' : 'dark'} />
          {cinematic ? null : <PrototypeBanner />}
          <OfflineBanner />
          {cinematic ? null : <ActivityLine />}
          <TermsProvider>
            <View style={{ flex: 1, backgroundColor: cinematic ? '#000000' : C.ink }}>
              <Navigator />
            </View>
          </TermsProvider>
          {!introDone ? <IntroSplash onDone={onIntroDone} /> : null}
        </LanguageProvider>
      </ToastProvider>
    </PhoneFrame>
  )
}

/**
 * Route guards. Signed-out people only see the auth screens; signed-in people
 * who have not finished onboarding only see onboarding; everyone else gets the app.
 */
function Navigator() {
  const { status } = useSession()
  const state = useAppState()
  const C = useColors()
  if (status === 'loading' || (status === 'signedIn' && state.isPending && state.fetchStatus !== 'idle')) return <LoadingScreen />
  const signedIn = status === 'signedIn'
  // If the state can't load (e.g. offline at launch) we still go to the app shell, which shows its own error/retry UI.
  const onboarded = state.data ? state.data.user.onboarded : signedIn
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink }, animation: 'fade' }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !onboarded}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && onboarded}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="deposit" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="withdraw" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="put-in" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="take-out" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="link-work" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="connect-job" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="employer-portal" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="earned-draw" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="portal" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="credit" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="employers" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="marketplace/index" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="marketplace/[id]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="marketplace/mine" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="partner-listings" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="activity" options={{ animation: 'slide_from_right' }} />
      </Stack.Protected>
    </Stack>
  )
}
