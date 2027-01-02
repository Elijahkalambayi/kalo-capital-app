import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { isLanguageCode, type LanguageCode } from './languages'

/**
 * The chosen language, saved on this device.
 *  - Web: localStorage (kept across visits).
 *  - iOS/Android: read synchronously from SecureStore at launch so the first
 *    screen is already in the right language.
 */
const KEY = 'kalo.language.v1'

export function loadSavedLanguage(): LanguageCode | null {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : SecureStore.getItem(KEY)
    return isLanguageCode(raw) ? raw : null
  } catch {
    return null
  }
}

export function saveLanguage(code: LanguageCode): void {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, code)
    else SecureStore.setItem(KEY, code)
  } catch {
    // Storage unavailable: the choice still applies for this session.
  }
}
