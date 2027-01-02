import { View } from 'react-native'
import { useColors } from '@/theme/ThemeProvider'
import { F, R } from '@/theme/tokens'
import { T } from './Text'
import { tr } from '@/i18n'

/** Placeholder mark until a partner supplies a real logo. */
export function PartnerLogo({ initials, size = 44 }: { initials: string; size?: number }) {
  const C = useColors()
  return (
    <View
      accessibilityLabel={tr('Logo placeholder {{1}}', { '1': initials })}
      style={{
        width: size,
        height: size,
        borderRadius: R.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: C.ghost,
        borderWidth: 1,
        borderColor: C.line2,
      }}
    >
      <T style={{ fontFamily: F.semibold, fontSize: size > 40 ? 14 : 12, color: C.onDark }}>{initials}</T>
    </View>
  )
}
