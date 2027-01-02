import { Stack } from 'expo-router'
import { useColors } from '@/theme/ThemeProvider'
import { useLanguage } from '@/i18n'

export default function AuthLayout() {
  const C = useColors()
  useLanguage()
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink }, animation: 'slide_from_right' }}>
      <Stack.Screen name="index" options={{ contentStyle: { backgroundColor: '#000000' }, animation: 'fade' }} />
    </Stack>
  )
}
