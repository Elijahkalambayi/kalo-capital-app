import { describe, expect, it } from 'vitest'
import {
  DEMO_EMPLOYERS,
  PAYDAY_CSV_HEADER,
  SHIFT_CSV_HEADER,
  dayIndexFromIsoDate,
  emailDomain,
  normalizeInviteCode,
  parseShiftCsv,
  paydayDeductionCsv,
  paydayDeductionRow,
  sampleShiftCsv,
} from '../src'

describe('employer invite codes and work email', () => {
  it('normalises invite codes and reads a work-email domain', () => {
    expect(normalizeInviteCode('  kalo-demo ')).toBe('KALO-DEMO')
    expect(emailDomain('Sam@Northgate-Logistics.Example')).toBe('northgate-logistics.example')
    expect(DEMO_EMPLOYERS.map((e) => e.inviteCode)).toEqual(['KALO-DEMO', 'APEX-LON'])
  })
})

describe('shift CSV parsing', () => {
  it('parses a header row and credits hours plus hourly rate in minor units', () => {
    const parsed = parseShiftCsv(`${SHIFT_CSV_HEADER}\nada@example.test,2026-12-17,8,13.50\n`)
    expect(parsed.errors).toEqual([])
    expect(parsed.rows).toHaveLength(1)
    expect(parsed.rows[0]).toMatchObject({
      email: 'ada@example.test',
      date: '2026-12-17',
      hoursHundredths: 800,
      hourlyRate: 13_50,
      dayIndex: 16,
    })
  })

  it('accepts a CSV without a header and half-hour shifts', () => {
    const parsed = parseShiftCsv('sam@apex-hospitality.example,2026-12-04,7.5,12.00')
    expect(parsed.errors).toEqual([])
    expect(parsed.rows[0]?.hoursHundredths).toBe(750)
    expect(parsed.rows[0]?.dayIndex).toBe(3)
  })

  it('rejects bad emails, dates, hours and rates', () => {
    const parsed = parseShiftCsv(`${SHIFT_CSV_HEADER}\nnot-an-email,17/12/2026,0,abc\n`)
    expect(parsed.rows).toHaveLength(0)
    expect(parsed.errors.length).toBeGreaterThan(0)
  })

  it('maps calendar days onto the simulated 0–27 index', () => {
    expect(dayIndexFromIsoDate('2026-12-01')).toBe(0)
    expect(dayIndexFromIsoDate('2026-12-31')).toBe(27)
    expect(dayIndexFromIsoDate('nope')).toBeNull()
  })

  it('builds a sample CSV for the signed-in worker', () => {
    expect(sampleShiftCsv('ada@example.test', '2026-12-17')).toContain('ada@example.test,2026-12-17,8,13.50')
  })
})

describe('payday deduction calculation', () => {
  it('adds open draws and capped fees, and ignores settled draws', () => {
    const row = paydayDeductionRow({
      employeeName: 'Ada',
      email: 'ada@example.test',
      payDate: '31 Dec 2026',
      draws: [
        { amount: 15_00, fee: 30, settled: false },
        { amount: 10_00, fee: 20, settled: false },
        { amount: 5_00, fee: 10, settled: true },
      ],
    })
    expect(row.drawsCount).toBe(2)
    expect(row.grossDrawn).toBe(25_00)
    expect(row.feeTotal).toBe(50)
    expect(row.totalPayrollDeduction).toBe(25_50)
  })

  it('exports a payroll CSV with pound amounts', () => {
    const csv = paydayDeductionCsv([
      paydayDeductionRow({
        employeeName: 'Ada Lovelace',
        email: 'ada@example.test',
        payDate: '31 Dec 2026',
        draws: [{ amount: 15_00, fee: 30, settled: false }],
      }),
    ])
    expect(csv.startsWith(PAYDAY_CSV_HEADER)).toBe(true)
    expect(csv).toContain('Ada Lovelace,ada@example.test,1,15.00,0.30,15.30,31 Dec 2026')
  })
})
