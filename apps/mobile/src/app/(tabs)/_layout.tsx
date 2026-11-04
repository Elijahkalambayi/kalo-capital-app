import { Tabs } from 'expo-router'
import { Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, type IconName } from '@/components/Icon'
import { tap } from '@/components/ui'
import { C, F } from '@/theme/tokens'

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'invest', title: 'Invest', icon: 'chart' },
  { name: 'credit', title: 'Credit', icon: 'credit' },
  { name: 'trust', title: 'Trust', icon: 'gauge' },
  { name: 'account', title: 'Account', icon: 'user' },
]

export default function TabsLayout() {
  const insets = useSafeAreaInsets()
  return (
    <Tabs
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: C.ink },
        tabBarActiveTintColor: C.paper,
        tabBarInactiveTintColor: C.onDark3,
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11.5 },
        tabBarStyle: {
          backgroundColor: 'rgba(14,14,13,0.97)',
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
            title: t.title,
            tabBarButtonTestID: `tab-${t.name}`,
            tabBarAccessibilityLabel: t.title,
            tabBarIcon: ({ color }) => <Icon name={t.icon} size={22} color={String(color)} />,
          }}
        />
      ))}
    </Tabs>
  )
}
