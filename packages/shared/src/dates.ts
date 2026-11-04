const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const

/**
 * The prototype runs on a simulated calendar. Month 0 is the calendar month the
 * account was created in (UTC), and "advance a month" moves the user forward.
 */
export function simulatedMonthLabel(epochMs: number, month: number, short = false): string {
  const start = new Date(epochMs)
  const total = start.getUTCFullYear() * 12 + start.getUTCMonth() + month
  const year = Math.floor(total / 12)
  const name = MONTHS[total % 12] ?? 'January'
  return `${short ? name.slice(0, 3) : name} ${year}`
}
