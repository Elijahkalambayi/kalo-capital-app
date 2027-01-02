/** Kalō line-icon set (24px grid, 1.6 stroke, round caps), shared with the landing page. */
import type { ReactNode } from 'react'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { useColors } from '@/theme/ThemeProvider'

const P: Record<string, ReactNode> = {
  arrowRight: <Path d="M5 12h14M13 6l6 6-6 6" />,
  arrowUpRight: <Path d="M7 17 17 7M8 7h9v9" />,
  arrowDown: <Path d="M12 5v14M6 13l6 6 6-6" />,
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  user: (
    <>
      <Circle cx="12" cy="8" r="3.6" />
      <Path d="M4.5 20c1.4-3.6 4.3-5.4 7.5-5.4s6.1 1.8 7.5 5.4" />
    </>
  ),
  users: (
    <>
      <Circle cx="9" cy="8.5" r="3.2" />
      <Path d="M3 19.5c1.1-3 3.3-4.6 6-4.6s4.9 1.6 6 4.6" />
      <Path d="M15.5 5.6a3.2 3.2 0 0 1 0 6.1M17.5 14.9c1.6.6 2.8 2 3.5 4.1" />
    </>
  ),
  shield: (
    <>
      <Path d="M12 3.2 19 6v5.6c0 4.4-3 7.9-7 9.2-4-1.3-7-4.8-7-9.2V6z" />
      <Path d="m9 12 2.2 2.2L15.5 10" />
    </>
  ),
  chart: <Path d="M4 19h16M6.5 15.5l4-4.5 3 3 5-6.5" />,
  pound: <Path d="M15.8 7.2A3.6 3.6 0 0 0 9.5 9.6V18M7 12.8h6.5M7 18h10" />,
  wallet: (
    <>
      <Rect x="3.5" y="6" width="17" height="13" rx="3" />
      <Path d="M3.5 10h17M16 14.5h1" />
    </>
  ),
  book: <Path d="M4 5.5c2.8-1 5.5-.8 8 1 2.5-1.8 5.2-2 8-1V19c-2.8-1-5.5-.8-8 1-2.5-1.8-5.2-2-8-1zM12 6.5V20" />,
  layout: (
    <>
      <Rect x="3.5" y="4" width="17" height="16" rx="3" />
      <Path d="M3.5 9.5h17M10 9.5V20" />
    </>
  ),
  gauge: (
    <>
      <Path d="M4.2 16.5a8 8 0 1 1 15.6 0" />
      <Path d="m12 13 3.5-4" />
    </>
  ),
  globe: (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5z" />
    </>
  ),
  bell: <Path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5h4" />,
  link: <Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  repeat: <Path d="M17 3.5 20 6.5l-3 3M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3M20 12.5v1a4 4 0 0 1-4 4H4" />,
  calendar: (
    <>
      <Rect x="4" y="5" width="16" height="15" rx="3" />
      <Path d="M4 10h16M8.5 3v4M15.5 3v4" />
    </>
  ),
  sparkle: <Path d="M12 3.5c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7z" />,
  briefcase: (
    <>
      <Rect x="3.5" y="7" width="17" height="12.5" rx="2.5" />
      <Path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17" />
    </>
  ),
  passport: (
    <>
      <Rect x="5" y="3.5" width="14" height="17" rx="2.5" />
      <Circle cx="12" cy="10.5" r="3" />
      <Path d="M9 16.5h6" />
    </>
  ),
  file: <Path d="M7 3.5h7l4.5 4.5v12.5H7zM14 3.5V8h4.5M9.5 13h6M9.5 16.5h4" />,
  seed: <Path d="M12 20.5v-8M12 12.5c0-4 2.6-7 7-7 0 4.2-2.8 7-7 7zM12 15c0-3-2-5.5-6-5.5 0 3.3 2.2 5.5 6 5.5z" />,
  key: (
    <>
      <Circle cx="8" cy="15" r="4" />
      <Path d="m11 12 8.5-8.5M16 6.5l2.5 2.5M14 8.5l2 2" />
    </>
  ),
  menu: <Path d="M4 8h16M4 16h16" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  linkedin: (
    <>
      <Rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <Path d="M8 10.5V16M8 7.6v.1M11.5 16v-5.5M11.5 13c0-1.6 1-2.6 2.4-2.6s2.1.9 2.1 2.6V16" />
    </>
  ),
  mail: (
    <>
      <Rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <Path d="m4 7 8 6 8-6" />
    </>
  ),
  info: (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 11v5.5M12 7.8v.1" />
    </>
  ),
  search: (
    <>
      <Circle cx="11" cy="11" r="6" />
      <Path d="m20 20-4.5-4.5" />
    </>
  ),
  home: <Path d="M4 11 12 4.5 20 11v8.5h-5.5v-5h-5v5H4z" />,
  grid: (
    <>
      <Rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
      <Rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
      <Rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
      <Rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
    </>
  ),
  arrowLeft: <Path d="M19 12H5M11 6l-6 6 6 6" />,
  minus: <Path d="M5 12h14" />,
  settings: (
    <>
      <Circle cx="12" cy="12" r="3" />
      <Path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" />
    </>
  ),
  logout: <Path d="M14 4.5H7.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M10.5 12H20M16.5 8l4 4-4 4" />,
  trash: <Path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7M10.3 10.5v5.5M13.7 10.5v5.5" />,
  download: <Path d="M12 4.5v10M7.5 10.5l4.5 4.5 4.5-4.5M5 19.5h14" />,
  clock: (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 7.5V12l3 2" />
    </>
  ),
  alert: (
    <>
      <Path d="M12 4 21 19.5H3z" />
      <Path d="M12 10v4M12 16.8v.1" />
    </>
  ),
  forward: <Path d="M5 6.5v11l7-5.5zM12.5 6.5v11l7-5.5z" />,
  credit: (
    <>
      <Rect x="3.5" y="5.5" width="17" height="13" rx="3" />
      <Path d="M7 14.5h4" />
      <Path d="M3.5 10h17" />
    </>
  ),
  sun: (
    <>
      <Circle cx="12" cy="12" r="3.6" />
      <Path d="M12 3.2v1.8M12 19v1.8M3.2 12h1.8M19 12h1.8M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M18.4 5.6l-1.3 1.3M6.9 17.1l-1.3 1.3" />
    </>
  ),
  moon: <Path d="M15.2 4.4A7.6 7.6 0 1 0 19.6 15 6.2 6.2 0 0 1 15.2 4.4z" />,
}

export type IconName = keyof typeof P

export function Icon({ name, size = 20, color, strokeWidth = 1.6 }: { name: string; size?: number; color?: string; strokeWidth?: number }) {
  const C = useColors()
  const stroke = color ?? C.onDark
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      pointerEvents="none"
    >
      {P[name]}
    </Svg>
  )
}
