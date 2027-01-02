import type { LanguageCode } from './languages'

type Dict = Record<string, string>

function localeDict(mod: unknown): Dict {
  const m = mod as { default?: Dict }
  return (m.default ?? m) as Dict
}

/** Each locale is its own chunk, loaded only when that language is used. */
const LOADERS: Record<Exclude<LanguageCode, 'en'>, () => Promise<unknown>> = {
  fr: () => import('./locales/fr.json'),
  'zh-Hans': () => import('./locales/zh-Hans.json'),
  'zh-Hant': () => import('./locales/zh-Hant.json'),
  es: () => import('./locales/es.json'),
  'pt-BR': () => import('./locales/pt-BR.json'),
  de: () => import('./locales/de.json'),
  it: () => import('./locales/it.json'),
  nl: () => import('./locales/nl.json'),
  pl: () => import('./locales/pl.json'),
  ro: () => import('./locales/ro.json'),
  tr: () => import('./locales/tr.json'),
  ru: () => import('./locales/ru.json'),
  uk: () => import('./locales/uk.json'),
  hi: () => import('./locales/hi.json'),
  bn: () => import('./locales/bn.json'),
  pa: () => import('./locales/pa.json'),
  ta: () => import('./locales/ta.json'),
  gu: () => import('./locales/gu.json'),
  sw: () => import('./locales/sw.json'),
  ln: () => import('./locales/ln.json'),
  lua: () => import('./locales/lua.json'),
  yo: () => import('./locales/yo.json'),
  ig: () => import('./locales/ig.json'),
  ha: () => import('./locales/ha.json'),
  am: () => import('./locales/am.json'),
  so: () => import('./locales/so.json'),
  zu: () => import('./locales/zu.json'),
  af: () => import('./locales/af.json'),
  tw: () => import('./locales/tw.json'),
  tl: () => import('./locales/tl.json'),
  vi: () => import('./locales/vi.json'),
  id: () => import('./locales/id.json'),
  ja: () => import('./locales/ja.json'),
  ko: () => import('./locales/ko.json'),
  th: () => import('./locales/th.json'),
}

const cache = new Map<LanguageCode, Dict>()

export async function loadLocale(code: LanguageCode): Promise<Dict | null> {
  if (code === 'en') return null
  const hit = cache.get(code)
  if (hit) return hit
  const mod = await LOADERS[code]()
  const dict = localeDict(mod)
  cache.set(code, dict)
  return dict
}
