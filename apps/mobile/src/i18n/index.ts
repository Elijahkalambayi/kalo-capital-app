import { getLocales } from 'expo-localization'
import i18n from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'
import { Platform } from 'react-native'
import { DEFAULT_LANGUAGE, isLanguageCode, isRtlLanguage, languageInfo, matchLanguage, LANGUAGES, type LanguageCode } from './languages'
import * as enModule from './locales/en.json'
import { loadLocale } from './loaders'
import { I18nManager } from 'react-native'

/** Metro may expose JSON as the module itself or under `.default`. */
function localeDict(mod: unknown): Record<string, string> {
  const m = mod as { default?: Record<string, string> }
  return (m.default ?? m) as Record<string, string>
}
const en = localeDict(enModule)
import { loadSavedLanguage, saveLanguage } from './storage'
import { PATTERN_ROWS } from './patterns'

export { LANGUAGES, languageInfo, type LanguageCode } from './languages'

/**
 * Translation keys are the English text itself, so tr('Sign up') reads naturally
 * in code and any missing translation falls back to English instead of a raw key.
 * Values use {{placeholders}} for bits that change, e.g. tr('From {{amount}}.', { amount }).
 */
export type TranslationKey = keyof typeof en

const resources = {
  en: { translation: en },
}

/** Languages the device or browser prefers, best first. */
function deviceLanguages(): string[] {
  try {
    const tags = getLocales().map((l) => [l.languageCode, l.languageScriptCode].filter(Boolean).join('-') || l.languageTag)
    if (tags.length) return tags
  } catch {
    // Fall through to the browser value.
  }
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') return [...(navigator.languages ?? []), navigator.language].filter(Boolean)
  return []
}

export function deviceLanguage(): LanguageCode | null {
  for (const tag of deviceLanguages()) {
    const match = matchLanguage(tag)
    if (match) return match
  }
  return null
}

export function detectLanguage(): LanguageCode {
  const saved = loadSavedLanguage()
  if (saved) return saved
  for (const tag of deviceLanguages()) {
    const match = matchLanguage(tag)
    if (match) return match
  }
  return DEFAULT_LANGUAGE
}

void i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGES.map((l) => l.code),
  partialBundledLanguages: true,
  keySeparator: false,
  nsSeparator: false,
  returnNull: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
})

export function currentLanguage(): LanguageCode {
  const lng = i18n.resolvedLanguage ?? i18n.language
  return isLanguageCode(lng) ? lng : DEFAULT_LANGUAGE
}

/** BCP 47 tag for Intl number, money and date formatting. */
export const intlLocale = () => languageInfo(currentLanguage()).intl

function applyDocumentLanguage(code: LanguageCode) {
  const rtl = isRtlLanguage(code)
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.lang = code
    document.documentElement.dir = rtl ? 'rtl' : 'ltr'
  }
  try {
    I18nManager.allowRTL(true)
    if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl)
  } catch {
    // Some platforms ignore RTL changes until reload.
  }
}

async function ensureLocale(code: LanguageCode) {
  if (code === 'en' || i18n.hasResourceBundle(code, 'translation')) return
  const dict = await loadLocale(code)
  if (dict) i18n.addResourceBundle(code, 'translation', dict, true, true)
}

/** Load the saved or device language before the first screen, without bundling every locale. */
export async function prepareLanguage(): Promise<void> {
  const code = detectLanguage()
  await ensureLocale(code)
  if (i18n.language !== code) await i18n.changeLanguage(code)
  applyDocumentLanguage(code)
}

/** Switch language straight away (no restart) and remember it on this device. */
export async function setLanguage(code: LanguageCode): Promise<void> {
  await ensureLocale(code)
  saveLanguage(code)
  await i18n.changeLanguage(code)
  applyDocumentLanguage(code)
}

export { loadRecentLanguages } from './storage'
export { searchLanguages, isRtlLanguage } from './languages'

type Vars = Record<string, string | number>

/** Translate an English UI string into the current language. */
export function tr(key: TranslationKey | (string & {}), vars?: Vars): string {
  return i18n.t(key, { defaultValue: key, ...(vars ?? {}) }) as string
}

type Pattern = [RegExp, string, (m: RegExpMatchArray) => Vars]
const PATTERNS: Pattern[] = []
/** Register a pattern for English text with changing parts. Capture groups become {{1}}, {{2}}… */
export function addPattern(re: RegExp, key: string, map?: (m: RegExpMatchArray) => Vars) {
  PATTERNS.push([re, key, map ?? ((m) => Object.fromEntries(m.slice(1).map((g, i) => [String(i + 1), g ?? ''])))])
}

/**
 * Translate text that arrives in English from shared code or the server
 * (labels, validation and error messages, activity titles). Unknown text is
 * shown as it came, so nothing ever disappears.
 */
/** Rewrite £ amounts inside a translated sentence so they follow the current language. */
function localizeMoney(text: string): string {
  if (currentLanguage() === 'en') return text
  return text.replace(/([+\-−]?)£(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{2}))?/g, (_all, sign: string, major: string, minor?: string) => {
    const n = Number(major.replace(/,/g, '')) + Number(minor ?? '0') / 100
    const formatted = new Intl.NumberFormat(intlLocale(), {
      style: 'currency',
      currency: 'GBP',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: minor ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(n)
    return `${sign === '−' ? '-' : sign}${formatted}`
  })
}

export function tx(text: string | null | undefined): string {
  if (!text) return text ?? ''
  if (currentLanguage() === 'en') return text
  if (i18n.exists(text)) return localizeMoney(tr(text))
  for (const [re, key, vars] of PATTERNS) {
    const m = re.exec(text)
    if (m) {
      const mapped = vars(m)
      for (const k of Object.keys(mapped)) {
        const v = mapped[k]
        if (typeof v === 'string') mapped[k] = localizeMoney(tx(v) === v ? v : tx(v))
      }
      return localizeMoney(tr(key, mapped))
    }
  }
  return text
}

/** Subscribe a component to language changes and get the current language. */
export function useLanguage(): LanguageCode {
  const { i18n: instance } = useTranslation()
  const lng = instance.resolvedLanguage ?? instance.language
  return isLanguageCode(lng) ? lng : DEFAULT_LANGUAGE
}

export default i18n

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTHS_SHORT_EN = MONTHS_EN.map((m) => m.slice(0, 3))

/**
 * Translate simulated-calendar labels from the server, e.g. "January 2027" or "Jan 2027",
 * and format them the way the current language writes month + year.
 */
export function txMonth(label: string | null | undefined): string {
  if (!label) return label ?? ''
  const m = /^([A-Z][a-z]{2,8}) (\d{4})$/.exec(label.trim())
  if (!m) return tx(label)
  let idx = MONTHS_EN.indexOf(m[1]!)
  const short = idx < 0
  if (short) idx = MONTHS_SHORT_EN.indexOf(m[1]!)
  if (idx < 0) return tx(label)
  const date = new Date(Date.UTC(Number(m[2]), idx, 1))
  return new Intl.DateTimeFormat(intlLocale(), { month: short ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
}

for (const [re, key] of PATTERN_ROWS) addPattern(re, key)
