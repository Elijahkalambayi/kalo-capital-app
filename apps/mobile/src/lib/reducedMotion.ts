import { useEffect, useState } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'

function webPrefersReducedMotion(): boolean {
  if (Platform.OS !== 'web') return false
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  } catch {
    return false
  }
}

/** True when the OS or browser asks for reduced motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(webPrefersReducedMotion)

  useEffect(() => {
    let alive = true
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive) setReduced(value || webPrefersReducedMotion())
      })
      .catch(() => undefined)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => setReduced(value || webPrefersReducedMotion()))
    return () => {
      alive = false
      sub.remove()
    }
  }, [])

  return reduced
}
