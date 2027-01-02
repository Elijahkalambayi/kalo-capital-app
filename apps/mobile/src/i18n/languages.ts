/**
 * Languages the app ships. To add a language, add it here and drop a matching
 * JSON file in ./locales (see README "Languages").
 */
export const LANGUAGES = [
  { code: 'en', nativeName: 'English', englishName: 'English', short: 'EN', intl: 'en-GB', rtl: false },
  { code: 'fr', nativeName: 'Français', englishName: 'French', short: 'FR', intl: 'fr-FR', rtl: false },
  { code: 'zh-Hans', nativeName: '简体中文', englishName: 'Chinese (Simplified)', short: '中文', intl: 'zh-CN', rtl: false },
  { code: 'zh-Hant', nativeName: '繁體中文', englishName: 'Chinese (Traditional)', short: '繁中', intl: 'zh-TW', rtl: false },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', short: 'ES', intl: 'es-ES', rtl: false },
  { code: 'pt-BR', nativeName: 'Português', englishName: 'Portuguese (Brazil)', short: 'PT', intl: 'pt-BR', rtl: false },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', short: 'DE', intl: 'de-DE', rtl: false },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', short: 'IT', intl: 'it-IT', rtl: false },
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', short: 'NL', intl: 'nl-NL', rtl: false },
  { code: 'pl', nativeName: 'Polski', englishName: 'Polish', short: 'PL', intl: 'pl-PL', rtl: false },
  { code: 'ro', nativeName: 'Română', englishName: 'Romanian', short: 'RO', intl: 'ro-RO', rtl: false },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', short: 'TR', intl: 'tr-TR', rtl: false },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', short: 'RU', intl: 'ru-RU', rtl: false },
  { code: 'uk', nativeName: 'Українська', englishName: 'Ukrainian', short: 'UK', intl: 'uk-UA', rtl: false },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', short: 'HI', intl: 'hi-IN', rtl: false },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', short: 'BN', intl: 'bn-BD', rtl: false },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', short: 'PA', intl: 'pa-IN', rtl: false },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', short: 'TA', intl: 'ta-IN', rtl: false },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', short: 'GU', intl: 'gu-IN', rtl: false },
  { code: 'sw', nativeName: 'Kiswahili', englishName: 'Swahili', short: 'SW', intl: 'sw-KE', rtl: false },
  { code: 'ln', nativeName: 'Lingála', englishName: 'Lingala', short: 'LN', intl: 'ln-CD', rtl: false },
  {
    code: 'lua',
    nativeName: 'Tshiluba',
    englishName: 'Tshiluba (Luba-Kasai)',
    short: 'LUA',
    intl: 'lua-CD',
    rtl: false,
    aliases: ['Ciluba', 'Luba-Kasai', 'Luba'],
  },
  { code: 'yo', nativeName: 'Yorùbá', englishName: 'Yoruba', short: 'YO', intl: 'yo-NG', rtl: false },
  { code: 'ig', nativeName: 'Igbo', englishName: 'Igbo', short: 'IG', intl: 'ig-NG', rtl: false },
  { code: 'ha', nativeName: 'Hausa', englishName: 'Hausa', short: 'HA', intl: 'ha-NG', rtl: false },
  { code: 'am', nativeName: 'አማርኛ', englishName: 'Amharic', short: 'AM', intl: 'am-ET', rtl: false },
  { code: 'so', nativeName: 'Soomaali', englishName: 'Somali', short: 'SO', intl: 'so-SO', rtl: false },
  { code: 'zu', nativeName: 'isiZulu', englishName: 'Zulu', short: 'ZU', intl: 'zu-ZA', rtl: false },
  { code: 'af', nativeName: 'Afrikaans', englishName: 'Afrikaans', short: 'AF', intl: 'af-ZA', rtl: false },
  { code: 'tw', nativeName: 'Twi', englishName: 'Twi', short: 'TW', intl: 'ak-GH', rtl: false },
  { code: 'tl', nativeName: 'Tagalog', englishName: 'Tagalog', short: 'TL', intl: 'fil-PH', rtl: false },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', short: 'VI', intl: 'vi-VN', rtl: false },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', short: 'ID', intl: 'id-ID', rtl: false },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', short: 'JA', intl: 'ja-JP', rtl: false },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', short: 'KO', intl: 'ko-KR', rtl: false },
  { code: 'th', nativeName: 'ไทย', englishName: 'Thai', short: 'TH', intl: 'th-TH', rtl: false },
] as const

export type LanguageCode = (typeof LANGUAGES)[number]['code']

export const DEFAULT_LANGUAGE: LanguageCode = 'en'

export const isLanguageCode = (value: unknown): value is LanguageCode => LANGUAGES.some((l) => l.code === value)

export const languageInfo = (code: LanguageCode) => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]

export const isRtlLanguage = (code: LanguageCode) => languageInfo(code).rtl

/** Map a device/browser locale tag (e.g. "fr-CA", "zh-TW", "zh-Hans-CN") to a shipped language, or null. */
export function matchLanguage(tag: string | null | undefined): LanguageCode | null {
  if (!tag) return null
  const lower = tag.toLowerCase().replace(/_/g, '-')
  const base = lower.split('-')[0] ?? ''
  if (base === 'zh') {
    if (/hant|-tw|-hk|-mo/.test(lower)) return 'zh-Hant'
    return 'zh-Hans'
  }
  if (base === 'pt') return 'pt-BR'
  if (base === 'fil' || base === 'tl') return 'tl'
  if (base === 'ak' || base === 'tw') return 'tw'
  const found = LANGUAGES.find((l) => l.code === base)
  return found ? found.code : null
}

export type CountryLanguages = { names: string[]; languages: LanguageCode[] }

/** Countries and places people may type, mapped to languages spoken there. */
export const COUNTRY_LANGUAGES: CountryLanguages[] = [
  { names: ['DR Congo', 'DRC', 'Congo', 'Congo-Kinshasa', 'Democratic Republic of the Congo', 'RDC', 'Kinshasa'], languages: ['ln', 'lua', 'fr', 'sw'] },
  { names: ['Congo-Brazzaville', 'Republic of the Congo'], languages: ['ln', 'fr'] },
  { names: ['Kasai', 'Kasayi', 'Kananga', 'Mbuji-Mayi'], languages: ['lua', 'fr'] },
  { names: ['Nigeria'], languages: ['en', 'yo', 'ig', 'ha'] },
  { names: ['Brazil', 'Brasil'], languages: ['pt-BR'] },
  { names: ['Portugal'], languages: ['pt-BR'] },
  { names: ['China', 'Mainland China'], languages: ['zh-Hans'] },
  { names: ['Taiwan', 'Hong Kong', 'Macau', 'Macao'], languages: ['zh-Hant'] },
  { names: ['France', 'Belgium', 'Senegal', 'Ivory Coast', "Cote d'Ivoire", 'Cameroon'], languages: ['fr'] },
  { names: ['Spain', 'Mexico', 'Argentina', 'Colombia', 'Chile', 'Peru'], languages: ['es'] },
  { names: ['Germany', 'Austria', 'Switzerland'], languages: ['de'] },
  { names: ['Italy'], languages: ['it'] },
  { names: ['Netherlands', 'Holland'], languages: ['nl'] },
  { names: ['Poland'], languages: ['pl'] },
  { names: ['Romania'], languages: ['ro'] },
  { names: ['Turkey', 'Turkiye'], languages: ['tr'] },
  { names: ['Russia'], languages: ['ru'] },
  { names: ['Ukraine'], languages: ['uk'] },
  { names: ['India'], languages: ['hi', 'en', 'bn', 'ta', 'gu', 'pa'] },
  { names: ['Bangladesh'], languages: ['bn'] },
  { names: ['Kenya', 'Tanzania', 'Uganda'], languages: ['sw', 'en'] },
  { names: ['Ghana'], languages: ['tw', 'en'] },
  { names: ['Ethiopia'], languages: ['am'] },
  { names: ['Somalia'], languages: ['so'] },
  { names: ['South Africa'], languages: ['zu', 'af', 'en'] },
  { names: ['Philippines'], languages: ['tl', 'en'] },
  { names: ['Vietnam'], languages: ['vi'] },
  { names: ['Indonesia'], languages: ['id'] },
  { names: ['Japan'], languages: ['ja'] },
  { names: ['Korea', 'South Korea'], languages: ['ko'] },
  { names: ['Thailand'], languages: ['th'] },
  { names: ['United Kingdom', 'UK', 'England', 'United States', 'USA', 'America', 'Canada', 'Australia'], languages: ['en'] },
  { names: ['Angola', 'Mozambique'], languages: ['pt-BR'] },
]

export function foldSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

function countryNameMatches(query: string, name: string): boolean {
  if (!name) return false
  if (name.includes(query)) return true
  // A longer query may contain a country name, but only as a whole word, and only
  // when the name is long enough that short codes like "uk" do not match "ukraine".
  if (name.length < 4) return false
  return query.split(/\s+/).includes(name)
}

/** Languages matching a typed language name (English or native) or a country. */
export function searchLanguages(query: string): LanguageCode[] {
  const q = foldSearch(query)
  if (!q) return LANGUAGES.map((l) => l.code)
  const hits = new Set<LanguageCode>()
  for (const country of COUNTRY_LANGUAGES) {
    if (country.names.some((name) => countryNameMatches(q, foldSearch(name)))) {
      for (const code of country.languages) hits.add(code)
    }
  }
  for (const lang of LANGUAGES) {
    const hay = [lang.nativeName, lang.englishName, lang.code, lang.short, ...('aliases' in lang ? lang.aliases : [])].map(foldSearch)
    if (hay.some((h) => h.includes(q))) hits.add(lang.code)
  }
  return LANGUAGES.map((l) => l.code).filter((code) => hits.has(code))
}
