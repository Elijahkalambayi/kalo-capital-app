/**
 * Kalō design tokens — copied 1:1 from the landing page (kalo-capital/src/styles/base.css)
 * and adapted to React Native (no CSS variables, explicit font families per weight).
 */
export const C = {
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
  onDark3: '#85857e',
  accent: '#2f8f6e',
  accentHi: '#6cc5a0',
  accentInk: '#1d6a50',
  line: 'rgba(245,245,242,0.09)',
  line2: 'rgba(245,245,242,0.15)',
  glassTop: 'rgba(245,245,242,0.06)',
  glassBottom: 'rgba(245,245,242,0.025)',
  ghost: 'rgba(245,245,242,0.03)',
  track: 'rgba(245,245,242,0.07)',
  danger: '#e8836f',
  dangerBg: 'rgba(232,131,111,0.1)',
  warn: '#e5b567',
  warnBg: 'rgba(229,181,103,0.1)',
  accentBg: 'rgba(108,197,160,0.1)',
} as const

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
