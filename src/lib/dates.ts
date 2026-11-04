/** Simulated calendar: month 0 is the month the account was created. */
export function monthDate(createdAt: number, m: number): Date {
  const d = new Date(createdAt)
  return new Date(d.getFullYear(), d.getMonth() + m, 1)
}
export function monthLabel(createdAt: number, m: number, short = false): string {
  return monthDate(createdAt, m).toLocaleDateString('en-GB', { month: short ? 'short' : 'long', year: 'numeric' })
}
