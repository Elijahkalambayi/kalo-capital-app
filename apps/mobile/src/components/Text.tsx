import { Text, type TextProps, type TextStyle } from 'react-native'
import { useColors } from '@/theme/ThemeProvider'
import { F, type ThemeColors } from '@/theme/tokens'

type Variant = 'display' | 'title' | 'h2' | 'h3' | 'body' | 'muted' | 'small' | 'fine' | 'eyebrow' | 'label' | 'num'

const ls = (size: number, em: number) => size * em

export function textStyles(C: ThemeColors): Record<Variant, TextStyle> {
  return {
    display: { fontFamily: F.medium, fontSize: 40, lineHeight: 42, letterSpacing: ls(40, -0.048), color: C.onDark },
    title: { fontFamily: F.medium, fontSize: 30, lineHeight: 34, letterSpacing: ls(30, -0.04), color: C.onDark },
    h2: { fontFamily: F.medium, fontSize: 22, lineHeight: 27, letterSpacing: ls(22, -0.03), color: C.onDark },
    h3: { fontFamily: F.medium, fontSize: 17, lineHeight: 22, letterSpacing: ls(17, -0.015), color: C.onDark },
    body: { fontFamily: F.regular, fontSize: 15.5, lineHeight: 23, color: C.onDark2 },
    muted: { fontFamily: F.regular, fontSize: 14.5, lineHeight: 21, color: C.onDark2 },
    small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.onDark3 },
    fine: { fontFamily: F.regular, fontSize: 12, lineHeight: 17, color: C.onDark3 },
    eyebrow: { fontFamily: F.semibold, fontSize: 12, lineHeight: 16, letterSpacing: ls(12, 0.16), textTransform: 'uppercase', color: C.onDark3 },
    label: { fontFamily: F.medium, fontSize: 13.5, lineHeight: 18, color: C.onDark2 },
    num: { fontFamily: F.medium, fontSize: 17, lineHeight: 22, color: C.onDark, fontVariant: ['tabular-nums'] },
  }
}

export function T({ v = 'body', style, ...rest }: TextProps & { v?: Variant }) {
  const C = useColors()
  return <Text {...rest} style={[textStyles(C)[v], style]} />
}

export const B = ({ children, style }: { children: React.ReactNode; style?: TextStyle }) => {
  const C = useColors()
  return <Text style={[{ fontFamily: F.semibold, color: C.onDark }, style]}>{children}</Text>
}
