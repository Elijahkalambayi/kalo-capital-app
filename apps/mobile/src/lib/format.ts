import { formatMoney, formatSignedMoney, type Currency } from '@kalo/shared'
import { currentLanguage, intlLocale, tr } from '@/i18n'

/**
 * Money, formatted for the current language.
 * English keeps the original "£1,234.56" output exactly; French writes "1 234,56 £"
 * and Simplified Chinese "£1,234.56".
 */
function intlMoney(pence: number, currency: Currency, signed: boolean): string {
  const value = pence / 100
  return new Intl.NumberFormat(intlLocale(), {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...(signed ? { signDisplay: 'exceptZero' as const } : {}),
  }).format(signed ? value : value)
}

export const gbp = (pence: number, currency: Currency = 'GBP') =>
  currentLanguage() === 'en' ? formatMoney(pence, currency) : intlMoney(pence, currency, false)
export const signedGbp = (pence: number, currency: Currency = 'GBP') =>
  currentLanguage() === 'en' ? formatSignedMoney(pence, currency) : intlMoney(pence, currency, true)
export const maskable = (pence: number, hide: boolean, currency: Currency = 'GBP') => (hide ? '£•••' : gbp(pence, currency))
export const pct = (bps: number) =>
  currentLanguage() === 'en'
    ? `${(bps / 100).toFixed(1)}%`
    : new Intl.NumberFormat(intlLocale(), { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bps / 10000)
export const earnedPayHours = (hundredths: number) =>
  tr('{{1}} h', { '1': new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(hundredths / 100) })
export function relativeTime(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000)
  if (s < 60) return tr('just now')
  if (s < 3600) return tr('{{1}} min ago', { '1': Math.floor(s / 60) })
  if (s < 86400) return tr('{{1}} h ago', { '1': Math.floor(s / 3600) })
  return new Date(ts).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' })
}

/** Format a plain date for the current language. */
export const formatDate = (d: Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat(intlLocale(), opts).format(d)
