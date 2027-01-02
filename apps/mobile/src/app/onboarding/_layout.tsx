import { useLanguage } from '@/i18n'
import { Stack } from 'expo-router'
import { useColors } from '@/theme/ThemeProvider'

export default function OnboardingLayout() {
  useLanguage()
  const C = useColors()
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink }, animation: 'slide_from_right' }} />
}
