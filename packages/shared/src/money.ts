/**
 * Money is always an integer count of the currency's minor unit (pence, cents).
 * Floats never touch balances: every amount is validated with Number.isSafeInteger,
 * which gives exact arithmetic up to ±9,007,199,254,740,991 minor units
 * (~£90 trillion), far beyond any wallet limit in this product.
 */

export const CURRENCIES = {
  GBP: { code: 'GBP', symbol: '£', minorUnits: 2, name: 'Pound sterling' },
  USD: { code: 'USD', symbol: '$', minorUnits: 2, name: 'US dollar' },
} as const

export type Currency = keyof typeof CURRENCIES
export const SUPPORTED_CURRENCIES = Object.keys(CURRENCIES) as Currency[]
/** Currencies a user can transact in today. USD is modelled end-to-end but not yet offered. */
export const ENABLED_CURRENCIES: readonly Currency[] = ['GBP']
export const DEFAULT_CURRENCY: Currency = 'GBP'

/** Integer amount in minor units. A plain number at runtime, documented by the alias. */
export type MinorUnits = number

export interface Money {
  readonly amount: MinorUnits
  readonly currency: Currency
}

export class MoneyError extends Error {
  override name = 'MoneyError'
}

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && value in CURRENCIES
}

export function assertMinorUnits(amount: number, label = 'amount'): asserts amount is MinorUnits {
  if (!Number.isSafeInteger(amount)) throw new MoneyError(`${label} must be a safe integer in minor units, got ${amount}`)
}

export function money(amount: MinorUnits, currency: Currency): Money {
  assertMinorUnits(amount)
  if (!isCurrency(currency)) throw new MoneyError(`Unsupported currency ${String(currency)}`)
  return { amount, currency }
}

function sameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new MoneyError(`Currency mismatch: ${a.currency} vs ${b.currency}`)
}

export function addMoney(a: Money, b: Money): Money {
  sameCurrency(a, b)
  return money(a.amount + b.amount, a.currency)
}

export function subtractMoney(a: Money, b: Money): Money {
  sameCurrency(a, b)
  return money(a.amount - b.amount, a.currency)
}

export function sumMinor(values: readonly MinorUnits[]): MinorUnits {
  let total = 0
  for (const v of values) {
    assertMinorUnits(v)
    total += v
  }
  assertMinorUnits(total, 'sum')
  return total
}

/** Group digits with commas without Intl (Hermes on older Android lacks full ICU). */
function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** "£1,234.56" / "-£3.00". Deterministic on every JS engine. */
export function formatMoney(amount: MinorUnits, currency: Currency = DEFAULT_CURRENCY): string {
  const meta = CURRENCIES[currency]
  const negative = amount < 0
  const abs = Math.abs(Math.round(amount))
  const factor = 10 ** meta.minorUnits
  const major = groupThousands(Math.floor(abs / factor).toString())
  const minor = (abs % factor).toString().padStart(meta.minorUnits, '0')
  return `${negative ? '-' : ''}${meta.symbol}${major}.${minor}`
}

/** "+£5.00" / "−£5.00" (true minus sign) / "£0.00". */
export function formatSignedMoney(amount: MinorUnits, currency: Currency = DEFAULT_CURRENCY): string {
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : ''
  return sign + formatMoney(Math.abs(amount), currency)
}

export type ParseAmountResult = { ok: true; amount: MinorUnits } | { ok: false; error: string }

/**
 * Parse what a person typed ("12", "12.5", "£1,000.00") into minor units using
 * string arithmetic only, so "0.1 + 0.2" style float errors cannot occur.
 */
export function parseAmount(raw: string, currency: Currency = DEFAULT_CURRENCY): ParseAmountResult {
  const meta = CURRENCIES[currency]
  const cleaned = raw.replace(/[£$,\s]/g, '')
  if (!cleaned) return { ok: false, error: 'Enter an amount.' }
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return { ok: false, error: 'Enter a valid amount, e.g. 10 or 12.50.' }
  const major = Number(match[1])
  const minor = Number((match[2] ?? '').padEnd(meta.minorUnits, '0') || '0')
  const amount = major * 10 ** meta.minorUnits + minor
  if (!Number.isSafeInteger(amount)) return { ok: false, error: 'That amount is too large.' }
  if (amount <= 0) return { ok: false, error: `Amount must be more than ${meta.symbol}0.` }
  return { ok: true, amount }
}

/** Rates are integer basis points (1 bp = 0.01%) so they can be stored and compared exactly. */
export type BasisPoints = number

export function formatBps(bps: BasisPoints, decimals = 1): string {
  return `${(bps / 100).toFixed(decimals)}%`
}

/**
 * amount × bps × months / (12 × 10,000), rounded half-up to the nearest minor unit.
 * Integer maths throughout; the only division is the final rounding step.
 */
export function simpleInterest(principal: MinorUnits, rateBps: BasisPoints, months: number): MinorUnits {
  assertMinorUnits(principal, 'principal')
  const numerator = principal * rateBps * months
  assertMinorUnits(numerator, 'interest numerator')
  return Math.floor((numerator + 60_000) / 120_000)
}
