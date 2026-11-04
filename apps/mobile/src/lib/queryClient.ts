import NetInfo from '@react-native-community/netinfo'
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query'
import { AppState, Platform } from 'react-native'
import { ApiError } from './api'

// Pause queries/mutations while offline and resume them on reconnect.
// Web: browser online/offline events (NetInfo's web module ignores them when navigator.connection exists).
// Native: NetInfo, which also knows whether the internet is actually reachable.
onlineManager.setEventListener((setOnline) => {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return () => {}
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update, false)
    window.addEventListener('offline', update, false)
    update()
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }
  return NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false))
})

// Refetch when the app returns to the foreground (web handles this itself).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'))
}

const retryable = (e: unknown) => e instanceof ApiError && e.retryable

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 5 * 60_000,
      // Only transport/5xx/429 failures are retried; 4xx answers are final.
      retry: (count, e) => count < 3 && retryable(e),
      retryDelay: (n) => Math.min(1000 * 2 ** n, 8000) + Math.random() * 300,
      networkMode: 'online',
    },
    mutations: {
      // Safe because every money mutation carries an Idempotency-Key that is
      // fixed for the lifetime of the user's action: a retry can never double-spend.
      retry: (count, e) => count < 2 && retryable(e),
      retryDelay: (n) => 800 * 2 ** n,
      networkMode: 'online',
    },
  },
})
