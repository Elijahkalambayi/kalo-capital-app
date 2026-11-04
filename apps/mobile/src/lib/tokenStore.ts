import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import type { SessionTokens } from '@kalo/shared'

/**
 * Session tokens at rest.
 *  - iOS/Android: expo-secure-store (Keychain / Android Keystore-backed), only
 *    readable after first unlock on this device, never synced to backups.
 *  - Web preview: sessionStorage (cleared when the tab closes). Browsers have
 *    no secure enclave; see SECURITY.md for the trade-off.
 */
const KEY = 'kalo.session.v1'
const OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }

export async function loadTokens(): Promise<SessionTokens | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.sessionStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY, OPTS)
    if (!raw) return null
    const t = JSON.parse(raw) as SessionTokens
    return typeof t.accessToken === 'string' && typeof t.refreshToken === 'string' ? t : null
  } catch {
    return null
  }
}

export async function saveTokens(tokens: SessionTokens): Promise<void> {
  const raw = JSON.stringify(tokens)
  if (Platform.OS === 'web') globalThis.sessionStorage?.setItem(KEY, raw)
  else await SecureStore.setItemAsync(KEY, raw, OPTS)
}

export async function clearTokens(): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.sessionStorage?.removeItem(KEY)
    else await SecureStore.deleteItemAsync(KEY, OPTS)
  } catch {
    // Nothing stored.
  }
}
