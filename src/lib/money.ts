/** All amounts are stored as integer pence to avoid floating-point drift. */
export type Pence = number

const fmt = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

export function gbp(p: Pence): string {
  return fmt.format(p / 100)
}

export function gbpSigned(p: Pence): string {
  return (p > 0 ? '+' : p < 0 ? '−' : '') + fmt.format(Math.abs(p) / 100)
}

/** Parse a user-typed amount like "12", "12.5", "£1,000.00". Returns pence or an error message. */
export function parseAmount(raw: string): { ok: true; pence: Pence } | { ok: false; error: string } {
  const s = raw.replace(/[£,\s]/g, '')
  if (!s) return { ok: false, error: 'Enter an amount.' }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false, error: 'Enter a valid amount, e.g. 10 or 12.50.' }
  const pence = Math.round(parseFloat(s) * 100)
  if (pence <= 0) return { ok: false, error: 'Amount must be more than £0.' }
  return { ok: true, pence }
}

export function pct(rate: number, dp = 1): string {
  return `${(rate * 100).toFixed(dp)}%`
}
