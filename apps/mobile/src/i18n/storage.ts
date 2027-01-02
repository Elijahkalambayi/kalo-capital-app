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
const RECENT_KEY = 'kalo.language.recent.v1'

function readRaw(key: string): string | null {
  try {
    return Platform.OS === 'web' ? (globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItem(key)
  } catch {
    return null
  }
}

function writeRaw(key: string, value: string): void {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value)
    else SecureStore.setItem(key, value)
  } catch {
    // Storage unavailable: the choice still applies for this session.
  }
}

export function loadSavedLanguage(): LanguageCode | null {
  const raw = readRaw(KEY)
  return isLanguageCode(raw) ? raw : null
}

export function saveLanguage(code: LanguageCode): void {
  writeRaw(KEY, code)
  const recent = loadRecentLanguages().filter((c) => c !== code)
  recent.unshift(code)
  writeRaw(RECENT_KEY, JSON.stringify(recent.slice(0, 5)))
}

export function loadRecentLanguages(): LanguageCode[] {
  try {
    const raw = readRaw(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isLanguageCode)
  } catch {
    return []
  }
}
