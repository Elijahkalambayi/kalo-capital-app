import Constants from 'expo-constants'
import { Platform } from 'react-native'

/**
 * Where the Kalo API lives.
 *  1. EXPO_PUBLIC_API_URL (inlined at build time) — set for web exports and EAS builds.
 *  2. In development on a device (Expo Go), the dev machine's LAN IP from Metro + :8787.
 *  3. localhost:8787 (web / simulators).
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL
  if (fromEnv) return fromEnv.replace(/\/+$/, '')
  const host = Constants.expoConfig?.hostUri?.split(':')[0]
  if (host && Platform.OS !== 'web') return `http://${host}:8787`
  return 'http://localhost:8787'
}

export const API_URL = resolveApiUrl()
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0'

/** Required wording; shown on every screen. */
export const PROTOTYPE_BANNER = 'Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered.'
