import { Pressable } from 'react-native'
import { TAP } from '@/theme/tokens'
import { useTheme } from '@/theme/ThemeProvider'
import { Icon } from './Icon'
import { tap } from './ui'
import { tr } from '@/i18n'

/** Compact sun/moon control for headers. Light is the default. */
export function ThemeToggle({ testID = 'theme-toggle' }: { testID?: string }) {
  const { mode, colors, toggle } = useTheme()
  const dark = mode === 'dark'
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={dark ? tr('Switch to light mode') : tr('Switch to dark mode')}
      onPress={() => {
        tap()
        toggle()
      }}
      style={{ width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', borderRadius: TAP / 2 }}
    >
      <Icon name={dark ? 'sun' : 'moon'} size={20} color={colors.onDark} />
    </Pressable>
  )
}
