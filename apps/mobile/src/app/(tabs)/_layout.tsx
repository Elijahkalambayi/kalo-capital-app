import { Tabs } from 'expo-router'
import { Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, type IconName } from '@/components/Icon'
import { tap } from '@/components/ui'
import { useColors } from '@/theme/ThemeProvider'
import { F } from '@/theme/tokens'
import { tr, useLanguage } from '@/i18n'

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'wallet', title: 'Wallet', icon: 'wallet' },
  { name: 'learn', title: 'Learn', icon: 'book' },
  { name: 'account', title: 'Profile', icon: 'user' },
]

export default function TabsLayout() {
  useLanguage()
  const insets = useSafeAreaInsets()
  const C = useColors()
  return (
    <Tabs
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: C.ink },
        tabBarActiveTintColor: C.onDark,
        tabBarInactiveTintColor: C.onDark3,
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11.5, lineHeight: 16 },
        tabBarStyle: {
          backgroundColor: C.tabBar,
          borderTopColor: C.line,
          height: 62 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, Platform.OS === 'web' ? 8 : 6),
        },
        tabBarItemStyle: { minHeight: 48 },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: tr(t.title),
            tabBarButtonTestID: `tab-${t.name}`,
            tabBarAccessibilityLabel: tr(t.title),
            tabBarIcon: ({ color }) => <Icon name={t.icon} size={22} color={String(color)} />,
          }}
        />
      ))}
    </Tabs>
  )
}
