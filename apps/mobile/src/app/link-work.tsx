import { Redirect } from 'expo-router'

/** Old Link Work route now opens the Connect Your Job flow. */
export default function LinkWork() {
  return <Redirect href="/connect-job" />
}
