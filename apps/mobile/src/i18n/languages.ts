/**
 * Languages the app ships. To add a language, add it here and drop a matching
 * JSON file in ./locales (see README "Languages").
 */
export const LANGUAGES = [
  { code: 'en', nativeName: 'English', short: 'EN', intl: 'en-GB' },
  { code: 'fr', nativeName: 'Français', short: 'FR', intl: 'fr-FR' },
  { code: 'zh-Hans', nativeName: '中文', short: '中文', intl: 'zh-CN' },
] as const

export type LanguageCode = (typeof LANGUAGES)[number]['code']

export const DEFAULT_LANGUAGE: LanguageCode = 'en'

export const isLanguageCode = (value: unknown): value is LanguageCode => LANGUAGES.some((l) => l.code === value)

export const languageInfo = (code: LanguageCode) => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]

/** Map a device/browser locale tag (e.g. "fr-CA", "zh-TW", "zh-Hans-CN") to a shipped language, or null. */
export function matchLanguage(tag: string | null | undefined): LanguageCode | null {
  if (!tag) return null
  const lower = tag.toLowerCase().replace(/_/g, '-')
  const base = lower.split('-')[0]
  if (base === 'en') return 'en'
  if (base === 'fr') return 'fr'
  if (base === 'zh') {
    // Traditional Chinese is not shipped yet, so fall back to English for those readers.
    if (/hant|-tw|-hk|-mo/.test(lower)) return null
    return 'zh-Hans'
  }
  return null
}
