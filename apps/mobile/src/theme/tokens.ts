/**
 * Kalō design tokens. Light is the default: white surfaces and near-black type.
 * Dark keeps the previous ink look. Brand green stays as the accent. No red.
 */

export type ColorMode = 'light' | 'dark'

export type ThemeColors = {
  ink: string
  ink2: string
  ink3: string
  ink4: string
  paper: string
  paper2: string
  white: string
  g100: string
  g200: string
  g300: string
  g400: string
  g500: string
  g600: string
  onDark: string
  onDark2: string
  onDark3: string
  accent: string
  accentHi: string
  accentInk: string
  line: string
  line2: string
  glassTop: string
  glassBottom: string
  ghost: string
  track: string
  danger: string
  dangerBg: string
  warn: string
  warnBg: string
  accentBg: string
  card: string
  overlay: string
  bannerBg: string
  bannerFg: string
  bannerBd: string
  tabBar: string
  toastBg: string
  shadow: string
  desk: string
  frameInner: string
}

/** Previous app look, used when dark mode is on. */
export const darkColors: ThemeColors = {
  ink: '#0c0c0b',
  ink2: '#121211',
  ink3: '#191917',
  ink4: '#232320',
  paper: '#f5f5f2',
  paper2: '#efefea',
  white: '#fbfbf9',
  g100: '#e6e6e1',
  g200: '#cfcfc9',
  g300: '#a3a39c',
  g400: '#75756f',
  g500: '#55554f',
  g600: '#3d3d39',
  onDark: '#f5f5f2',
  onDark2: '#b3b3ac',
  onDark3: '#9a9a93',
  accent: '#2f8f6e',
  accentHi: '#6cc5a0',
  accentInk: '#1d6a50',
  line: 'rgba(245,245,242,0.09)',
  line2: 'rgba(245,245,242,0.15)',
  glassTop: 'rgba(245,245,242,0.06)',
  glassBottom: 'rgba(245,245,242,0.025)',
  ghost: 'rgba(245,245,242,0.03)',
  track: 'rgba(245,245,242,0.07)',
  danger: '#e0a15a',
  dangerBg: 'rgba(224,161,90,0.12)',
  warn: '#e5b567',
  warnBg: 'rgba(229,181,103,0.1)',
  accentBg: 'rgba(108,197,160,0.1)',
  card: 'rgba(18,18,17,0.72)',
  overlay: 'rgba(245,245,242,0.06)',
  bannerBg: '#17140d',
  bannerFg: '#e9cf9f',
  bannerBd: 'rgba(229,181,103,0.22)',
  tabBar: 'rgba(14,14,13,0.97)',
  toastBg: '#1d1d1b',
  shadow: '#000000',
  desk: '#0c0c0b',
  frameInner: '#0a0a09',
}

/** Default look: white background, black writing, green brand accent. */
export const lightColors: ThemeColors = {
  ink: '#ffffff',
  ink2: '#f6f6f4',
  ink3: '#efefec',
  ink4: '#e6e6e1',
  paper: '#111111',
  paper2: '#1c1c1c',
  white: '#ffffff',
  g100: '#e6e6e1',
  g200: '#cfcfc9',
  g300: '#8a8a84',
  g400: '#5c5c56',
  g500: '#3d3d39',
  g600: '#2a2a27',
  onDark: '#111111',
  onDark2: '#3d3d39',
  onDark3: '#55554f',
  accent: '#1d6a50',
  accentHi: '#1d6a50',
  accentInk: '#164e3b',
  line: 'rgba(17,17,17,0.10)',
  line2: 'rgba(17,17,17,0.16)',
  glassTop: 'rgba(17,17,17,0.02)',
  glassBottom: 'rgba(17,17,17,0.01)',
  ghost: 'rgba(17,17,17,0.04)',
  track: 'rgba(17,17,17,0.08)',
  danger: '#8a4b12',
  dangerBg: 'rgba(138,75,18,0.10)',
  warn: '#7a4e00',
  warnBg: 'rgba(122,78,0,0.10)',
  accentBg: 'rgba(29,106,80,0.10)',
  card: '#ffffff',
  overlay: 'rgba(17,17,17,0.05)',
  bannerBg: '#fff8eb',
  bannerFg: '#5c4308',
  bannerBd: 'rgba(122,78,0,0.22)',
  tabBar: 'rgba(255,255,255,0.97)',
  toastBg: '#ffffff',
  shadow: '#111111',
  desk: '#f3f3f0',
  frameInner: '#ffffff',
}

export const palettes: Record<ColorMode, ThemeColors> = {
  light: lightColors,
  dark: darkColors,
}

/** @deprecated Prefer useColors() so screens follow light and dark mode. Defaults to light. */
export const C = lightColors

export const R = { sm: 10, md: 16, lg: 24, xl: 32, pill: 999 } as const

export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const

/** Inter, loaded via @expo-google-fonts/inter. Landing uses Inter Variable 460–560. */
export const F = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const

/** Minimum tap target (Apple HIG 44pt / Material 48dp). */
export const TAP = 48

/** Phone frame width for the desktop web preview. */
export const FRAME_W = 420
