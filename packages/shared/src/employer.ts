import type { MinorUnits } from './money'
import { parseAmount } from './money'

/** Pay cycles used by UK pilot employers in the prototype. */
export const PAY_CYCLES = ['weekly', 'fortnightly', 'monthly'] as const
export type PayCycle = (typeof PAY_CYCLES)[number]

export const PAY_CYCLE_LABEL: Record<PayCycle, string> = {
  weekly: 'Weekly',
  fortnightly: 'Every two weeks',
  monthly: 'Monthly',
}

/** How a worker's job was linked or how shifts arrived. */
export const SHIFT_SYNC_METHODS = ['invite_code', 'work_email', 'sample_sync', 'csv_upload', 'demo_connector'] as const
export type ShiftSyncMethod = (typeof SHIFT_SYNC_METHODS)[number]

export const SHIFT_SYNC_LABEL: Record<ShiftSyncMethod, string> = {
  invite_code: 'Employer invite code',
  work_email: 'Work email match',
  sample_sync: 'Sample rota sync',
  csv_upload: 'Shift CSV upload',
  demo_connector: 'Demo payroll connector',
}

/** Preview-only payroll and rota names. No live partner connection is made. */
export const PAYROLL_ROTA_CONNECTORS = ['deputy', 'xero', 'sage', 'brightpay', 'planday', 'adp'] as const
export type PayrollRotaConnector = (typeof PAYROLL_ROTA_CONNECTORS)[number]

export const PAYROLL_ROTA_LABEL: Record<PayrollRotaConnector, string> = {
  deputy: 'Deputy',
  xero: 'Xero',
  sage: 'Sage',
  brightpay: 'BrightPay',
  planday: 'Planday',
  adp: 'ADP',
}

export const PAYDAY_SETTLEMENT_NOTE = 'Settled automatically on payday through payroll. No interest and no debt collectors.'

export const PILOT_STATUS_BADGE = 'Pilot Prototype — Simulated Data'

export const PROTOTYPE_EMPLOYER_NOTICE =
  'This is a prototype using simulated test money and simulated employer and payroll connections. Kalo Capital is not authorised by the FCA.'

export interface DemoEmployerSeed {
  id: string
  name: string
  inviteCode: string
  workEmailDomain: string
  payCycle: PayCycle
  hourlyRate: MinorUnits
}

/** Realistic UK pilot demo employers, pre-seeded for invite-code linking. */
export const DEMO_EMPLOYERS: readonly DemoEmployerSeed[] = [
  {
    id: 'emp_northgate',
    name: 'Northgate Logistics Ltd',
    inviteCode: 'KALO-DEMO',
    workEmailDomain: 'northgate-logistics.example',
    payCycle: 'monthly',
    hourlyRate: 13_50,
  },
  {
    id: 'emp_apex',
    name: 'Apex Hospitality Group',
    inviteCode: 'APEX-LON',
    workEmailDomain: 'apex-hospitality.example',
    payCycle: 'weekly',
    hourlyRate: 12_00,
  },
]

export const SAMPLE_SYNC_HOURS_HUNDREDTHS = 800
export const SHIFT_CSV_HEADER = 'email,date,hours,hourly_rate'
export const PAYDAY_CSV_HEADER = 'employee_name,email,draws_count,gross_drawn,fee_total,total_payroll_deduction,pay_date'
export const MAX_SHIFT_CSV_ROWS = 200

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase()
}

export function emailDomain(email: string): string {
  const at = email.trim().toLowerCase().lastIndexOf('@')
  return at >= 0
    ? email
        .trim()
        .toLowerCase()
        .slice(at + 1)
    : ''
}

export interface ShiftCsvRow {
  line: number
  email: string
  date: string
  hoursHundredths: number
  hourlyRate: MinorUnits
  dayIndex: number
}

export interface ShiftCsvParseResult {
  rows: ShiftCsvRow[]
  errors: { line: number; message: string }[]
}

function parseHoursHundredths(raw: string): number | null {
  const cleaned = raw.trim()
  const match = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const whole = Number(match[1])
  const frac = Number((match[2] ?? '').padEnd(2, '0') || '0')
  const hundredths = whole * 100 + frac
  if (!Number.isSafeInteger(hundredths) || hundredths <= 0 || hundredths > 24_00) return null
  return hundredths
}

/** Map a calendar date onto the prototype's 0–27 simulated day index. */
export function dayIndexFromIsoDate(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  if (!match) return null
  const day = Number(match[3])
  if (day < 1 || day > 31) return null
  return Math.min(27, day - 1)
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      cells.push(current.trim())
      current = ''
    } else current += ch
  }
  cells.push(current.trim())
  return cells
}

/**
 * Parse a simple shift CSV: email,date,hours,hourly_rate.
 * Dates are YYYY-MM-DD. Hours are decimal hours. Hourly rate is pounds, e.g. 13.50.
 */
export function parseShiftCsv(raw: string): ShiftCsvParseResult {
  const lines = raw
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const rows: ShiftCsvRow[] = []
  const errors: { line: number; message: string }[] = []
  if (lines.length === 0) return { rows, errors: [{ line: 0, message: 'Paste or upload a shift CSV first.' }] }

  let start = 0
  const first = splitCsvLine(lines[0]!).map((c) => c.toLowerCase())
  if (first[0] === 'email' && first.includes('hours')) start = 1

  if (lines.length - start > MAX_SHIFT_CSV_ROWS) {
    return { rows, errors: [{ line: 0, message: `Keep the CSV to ${MAX_SHIFT_CSV_ROWS} shift rows.` }] }
  }

  for (let i = start; i < lines.length; i++) {
    const lineNo = i + 1
    const cells = splitCsvLine(lines[i]!)
    if (cells.length < 4) {
      errors.push({ line: lineNo, message: 'Each row needs email, date, hours and hourly_rate.' })
      continue
    }
    const email = cells[0]!.trim().toLowerCase()
    const date = cells[1]!.trim()
    const hoursHundredths = parseHoursHundredths(cells[2]!)
    const rate = parseAmount(cells[3]!)
    const dayIndex = dayIndexFromIsoDate(date)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ line: lineNo, message: 'Enter a valid work email.' })
      continue
    }
    if (dayIndex === null) {
      errors.push({ line: lineNo, message: 'Use a date like 2026-12-17.' })
      continue
    }
    if (hoursHundredths === null) {
      errors.push({ line: lineNo, message: 'Hours must be more than 0 and no more than 24.' })
      continue
    }
    if (!rate.ok) {
      errors.push({ line: lineNo, message: 'Hourly rate must look like 13.50.' })
      continue
    }
    rows.push({ line: lineNo, email, date, hoursHundredths, hourlyRate: rate.amount, dayIndex })
  }
  return { rows, errors }
}

export interface PaydayDeductionInput {
  employeeName: string
  email: string
  draws: readonly { amount: MinorUnits; fee: MinorUnits; settled: boolean }[]
  payDate: string
}

export interface PaydayDeductionRow {
  employeeName: string
  email: string
  drawsCount: number
  grossDrawn: MinorUnits
  feeTotal: MinorUnits
  totalPayrollDeduction: MinorUnits
  payDate: string
}

/** Open (unsettled) Anytime Pay draws for the current pay cycle. */
export function paydayDeductionRow(input: PaydayDeductionInput): PaydayDeductionRow {
  const open = input.draws.filter((d) => !d.settled)
  const grossDrawn = open.reduce((a, d) => a + d.amount, 0)
  const feeTotal = open.reduce((a, d) => a + d.fee, 0)
  return {
    employeeName: input.employeeName,
    email: input.email,
    drawsCount: open.length,
    grossDrawn,
    feeTotal,
    totalPayrollDeduction: grossDrawn + feeTotal,
    payDate: input.payDate,
  }
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`
  return value
}

function pounds(amount: MinorUnits): string {
  return (amount / 100).toFixed(2)
}

export function paydayDeductionCsv(rows: readonly PaydayDeductionRow[]): string {
  const lines = [PAYDAY_CSV_HEADER]
  for (const row of rows) {
    lines.push(
      [
        csvEscape(row.employeeName),
        csvEscape(row.email),
        String(row.drawsCount),
        pounds(row.grossDrawn),
        pounds(row.feeTotal),
        pounds(row.totalPayrollDeduction),
        csvEscape(row.payDate),
      ].join(','),
    )
  }
  return `${lines.join('\n')}\n`
}

export function sampleShiftCsv(email: string, date: string, hours = '8', hourlyRate = '13.50'): string {
  return `${SHIFT_CSV_HEADER}\n${email},${date},${hours},${hourlyRate}\n`
}
