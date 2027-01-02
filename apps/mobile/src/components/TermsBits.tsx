import { TERMS_VERSION } from '@kalo/shared'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useColors } from '@/theme/ThemeProvider'
import { F, S, TAP } from '@/theme/tokens'
import { Icon } from './Icon'
import { T } from './Text'
import { TermsScreen } from './TermsScreen'
import { tap } from './ui'
import { intlLocale, tr, tx } from '@/i18n'

interface TermsCtx {
  open: boolean
  show: () => void
  hide: () => void
}

const Ctx = createContext<TermsCtx | null>(null)

/** Full-screen Terms overlay. It sits above the current route so sign-up inputs stay put. */
export function TermsProvider({ children }: { children: ReactNode }) {
  const C = useColors()
  const [open, setOpen] = useState(false)
  const show = useCallback(() => setOpen(true), [])
  const hide = useCallback(() => setOpen(false), [])
  const value = useMemo(() => ({ open, show, hide }), [open, show, hide])
  return (
    <Ctx.Provider value={value}>
      <View style={{ flex: 1 }}>
        {children}
        {open ? (
          <View style={[StyleSheet.absoluteFill, { zIndex: 40, backgroundColor: C.ink }]} testID="terms-overlay">
            <TermsScreen onClose={hide} />
          </View>
        ) : null}
      </View>
    </Ctx.Provider>
  )
}

export function useTerms() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useTerms outside TermsProvider')
  return v
}

/** Tappable “Terms & Conditions” text used on signup, settings, and money flows. */
export function TermsLink({ testID = 'terms-link', label = tr('Terms & Conditions') }: { testID?: string; label?: string }) {
  const { show } = useTerms()
  const C = useColors()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => {
        tap()
        show()
      }}
      hitSlop={8}
      style={{ minHeight: TAP, justifyContent: 'center' }}
    >
      <T style={{ fontFamily: F.semibold, fontSize: 14.5, lineHeight: 21, color: C.accentHi, textDecorationLine: 'underline' }}>{label}</T>
    </Pressable>
  )
}

/** Subtle reminder on Anytime Pay and Kalo Pot confirmation surfaces. */
export function TermsReminder({ testID, children }: { testID: string; children: ReactNode }) {
  return (
    <View testID={testID} style={{ gap: 6 }}>
      <T v="fine">{typeof children === 'string' ? tx(children) : children}</T>
      <TermsLink testID={`${testID}-link`} label={tr('Read the full Terms & Conditions')} />
    </View>
  )
}

export function TermsRow({ acceptedAt, version }: { acceptedAt: number | null; version: string | null }) {
  const { show } = useTerms()
  const C = useColors()
  const status = acceptedAt
    ? tr('Agreed {{1}} · Version {{2}}', { '1': formatAcceptedAt(acceptedAt), '2': version ?? TERMS_VERSION })
    : tr('Not recorded on this older demo account. You can still read the current Terms.')
  return (
    <Pressable
      testID="open-terms"
      accessibilityRole="button"
      accessibilityLabel={tr('Terms & Conditions')}
      onPress={() => {
        tap()
        show()
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: TAP }}
    >
      <Icon name="file" size={20} color={C.accentHi} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3" style={{ fontSize: 15.5 }}>
          {' '}
          {tr('Terms & Conditions')}{' '}
        </T>
        <T v="small" testID="terms-status">
          {status}
        </T>
      </View>
      <Icon name="arrowRight" size={18} color={C.onDark3} />
    </Pressable>
  )
}

function formatAcceptedAt(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return tr('at signup')
  }
}
