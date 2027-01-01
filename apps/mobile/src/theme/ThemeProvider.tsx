import * as SecureStore from 'expo-secure-store'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { palettes, type ColorMode, type ThemeColors } from './tokens'

const KEY = 'kalo.theme.v1'
const OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }

type ThemeValue = {
  mode: ColorMode
  colors: ThemeColors
  setMode: (mode: ColorMode) => void
  toggle: () => void
}

const ThemeCtx = createContext<ThemeValue>({
  mode: 'light',
  colors: palettes.light,
  setMode: () => undefined,
  toggle: () => undefined,
})

async function loadMode(): Promise<ColorMode | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY, OPTS)
    return raw === 'dark' || raw === 'light' ? raw : null
  } catch {
    return null
  }
}

async function saveMode(mode: ColorMode): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, mode)
    else await SecureStore.setItemAsync(KEY, mode, OPTS)
  } catch {
    // Preference stays in memory if storage is unavailable.
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ColorMode>('light')

  useEffect(() => {
    void loadMode().then((stored) => {
      if (stored) setModeState(stored)
    })
  }, [])

  const setMode = useCallback((next: ColorMode) => {
    setModeState(next)
    void saveMode(next)
  }, [])

  const toggle = useCallback(() => {
    setModeState((current) => {
      const next = current === 'light' ? 'dark' : 'light'
      void saveMode(next)
      return next
    })
  }, [])

  const value = useMemo<ThemeValue>(() => ({ mode, colors: palettes[mode], setMode, toggle }), [mode, setMode, toggle])
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>
}

export function useTheme() {
  return useContext(ThemeCtx)
}

export function useColors() {
  return useTheme().colors
}
