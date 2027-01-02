import { createContext, useContext, useState, type ReactNode } from 'react'
import { Modal, Pressable, View } from 'react-native'
import { LANGUAGES, languageInfo, setLanguage, tr, useLanguage, type LanguageCode } from '@/i18n'
import { useColors } from '@/theme/ThemeProvider'
import { F, R, S, TAP } from '@/theme/tokens'
import { Icon } from './Icon'
import { T } from './Text'
import { tap } from './ui'

const PickerCtx = createContext<() => void>(() => undefined)

/** Holds the one language sheet for the whole app, so any globe button can open it. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <PickerCtx.Provider value={() => setOpen(true)}>
      {children}
      <LanguageSheet visible={open} onClose={() => setOpen(false)} />
    </PickerCtx.Provider>
  )
}

export const useOpenLanguagePicker = () => useContext(PickerCtx)

/**
 * Globe + current language code. The globe is a universal symbol, so someone who
 * picked a language they can't read can always find their way back.
 */
export function LanguageButton({ tone = 'auto', testID = 'language-button' }: { tone?: 'auto' | 'onVideo'; testID?: string }) {
  const C = useColors()
  const lang = useLanguage()
  const open = useOpenLanguagePicker()
  const info = languageInfo(lang)
  const onVideo = tone === 'onVideo'
  const fg = onVideo ? '#f5f5f2' : C.onDark
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${tr('Language')}: ${info.nativeName}`}
      hitSlop={8}
      onPress={() => {
        tap()
        open()
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 36,
        paddingHorizontal: 12,
        borderRadius: R.pill,
        borderWidth: 1,
        borderColor: onVideo ? 'rgba(245,245,242,0.45)' : C.line2,
        backgroundColor: onVideo ? 'rgba(0,0,0,0.45)' : C.ink3,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Icon name="globe" size={17} color={fg} />
      <T style={{ fontFamily: F.semibold, fontSize: 13, lineHeight: 18, color: fg }}>{info.short}</T>
    </Pressable>
  )
}

/** First item in Profile → Settings: shows the current language and opens the same sheet. */
export function LanguageSettingRow() {
  const C = useColors()
  const lang = useLanguage()
  const open = useOpenLanguagePicker()
  const info = languageInfo(lang)
  return (
    <Pressable
      testID="settings-language"
      accessibilityRole="button"
      accessibilityLabel={`${tr('Language')}: ${info.nativeName}`}
      onPress={() => {
        tap()
        open()
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: TAP + 8, opacity: pressed ? 0.8 : 1 })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: C.ink3,
          borderWidth: 1,
          borderColor: C.line2,
        }}
      >
        <Icon name="globe" size={19} color={C.onDark} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="label" style={{ color: C.onDark }}>
          {tr('Language')}
        </T>
        {lang !== 'en' ? (
          <T v="fine" style={{ color: C.onDark3 }}>
            Language
          </T>
        ) : null}
      </View>
      <T v="label" testID="settings-language-current">
        {info.nativeName}
      </T>
      <Icon name="arrowRight" size={16} color={C.onDark3} />
    </Pressable>
  )
}

function LanguageSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const C = useColors()
  const lang = useLanguage()
  const choose = (code: LanguageCode) => {
    tap()
    void setLanguage(code)
    onClose()
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        testID="language-sheet-backdrop"
        onPress={onClose}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center' }}
      >
        <Pressable
          testID="language-sheet"
          onPress={() => undefined}
          accessibilityViewIsModal
          style={{
            width: '100%',
            maxWidth: 440,
            backgroundColor: C.ink2 ?? C.ink,
            borderTopLeftRadius: R.lg,
            borderTopRightRadius: R.lg,
            padding: S.xl,
            paddingBottom: S.xxl,
            gap: S.sm,
            borderWidth: 1,
            borderColor: C.line,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.sm, marginBottom: S.sm }}>
            <Icon name="globe" size={22} color={C.onDark} />
            <View style={{ flex: 1 }}>
              <T v="h3" testID="language-sheet-title">
                {tr('Language')}
              </T>
              {lang !== 'en' ? (
                <T v="fine" style={{ color: C.onDark3 }}>
                  Language
                </T>
              ) : null}
            </View>
            <Pressable
              testID="language-sheet-close"
              accessibilityRole="button"
              accessibilityLabel={tr('Close')}
              onPress={onClose}
              style={{ width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="close" size={20} color={C.onDark} />
            </Pressable>
          </View>
          {LANGUAGES.map((l) => {
            const selected = l.code === lang
            return (
              <Pressable
                key={l.code}
                testID={`language-option-${l.code}`}
                accessibilityRole="radio"
                accessibilityState={{ selected, checked: selected }}
                accessibilityLabel={l.nativeName}
                onPress={() => choose(l.code)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: S.md,
                  minHeight: 56,
                  paddingHorizontal: S.lg,
                  borderRadius: R.md,
                  borderWidth: 1,
                  borderColor: selected ? C.onDark : C.line,
                  backgroundColor: selected ? C.ink3 : 'transparent',
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <T style={{ fontFamily: F.semibold, fontSize: 12, color: C.onDark3, width: 34 }}>{l.short}</T>
                <T style={{ flex: 1, fontFamily: F.medium, fontSize: 17, lineHeight: 24, color: C.onDark }}>{l.nativeName}</T>
                {selected ? <Icon name="check" size={20} color={C.onDark} /> : null}
              </Pressable>
            )
          })}
        </Pressable>
      </Pressable>
    </Modal>
  )
}
