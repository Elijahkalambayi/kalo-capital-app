import { describe, expect, it } from 'vitest'
import { CURRENCIES, MoneyError, addMoney, currencySchema, formatMoney, formatSignedMoney, money, parseAmount, simpleInterest, sumMinor } from '../src'

describe('Money', () => {
  it('formats minor units without Intl', () => {
    expect(formatMoney(123456)).toBe('£1,234.56')
    expect(formatMoney(-300)).toBe('-£3.00')
    expect(formatMoney(5, 'USD')).toBe('$0.05')
    expect(formatSignedMoney(500)).toBe('+£5.00')
    expect(formatSignedMoney(-500)).toBe('−£5.00')
  })

  it('parses typed amounts with string arithmetic (no float drift)', () => {
    expect(parseAmount('0.29')).toEqual({ ok: true, amount: 29 })
    expect(parseAmount('£1,000.5')).toEqual({ ok: true, amount: 100050 })
    expect(parseAmount('1.005').ok).toBe(false)
    expect(parseAmount('').ok).toBe(false)
    expect(parseAmount('0').ok).toBe(false)
    expect(parseAmount('-5').ok).toBe(false)
  })

  it('rejects non-integer or unsafe amounts and mixed currencies', () => {
    expect(() => money(1.5, 'GBP')).toThrow(MoneyError)
    expect(() => money(Number.MAX_SAFE_INTEGER + 1, 'GBP')).toThrow(MoneyError)
    expect(() => addMoney(money(1, 'GBP'), money(1, 'USD'))).toThrow(/Currency mismatch/)
    expect(() => sumMinor([Number.MAX_SAFE_INTEGER, 1])).toThrow(MoneyError)
  })

  it('computes simple interest in integer maths with half-up rounding', () => {
    // £50 at 19.9% for 3 months = £2.4875 → £2.49
    expect(simpleInterest(50_00, 1990, 3)).toBe(249)
    expect(simpleInterest(0, 1990, 3)).toBe(0)
    expect(simpleInterest(1_00, 620, 6)).toBe(3) // 3.1p → 3p
  })

  it('keeps the zod currency enum in sync with CURRENCIES', () => {
    expect([...currencySchema.unwrap().options].sort()).toEqual(Object.keys(CURRENCIES).sort())
  })
})
