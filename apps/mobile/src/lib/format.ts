import { formatMoney, type Currency } from '@kalo/shared'

export const gbp = (pence: number, currency: Currency = 'GBP') => formatMoney(pence, currency)
export const maskable = (pence: number, hide: boolean, currency: Currency = 'GBP') => (hide ? '£•••' : formatMoney(pence, currency))
export const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`
export const earnedPayHours = (hundredths: number) => `${(hundredths / 100).toFixed(1)} h`
export function relativeTime(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
