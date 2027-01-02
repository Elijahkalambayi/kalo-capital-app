import { useLanguage } from '@/i18n'
import { Redirect } from 'expo-router'

/** Old Link Work route now opens the Connect Your Job flow. */
export default function LinkWork() {
  useLanguage()
  return <Redirect href="/connect-job" />
}
