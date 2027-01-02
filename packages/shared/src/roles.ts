/** People can hold more than one role. "Invest" is not a role. */
export const USER_ROLES = ['borrower', 'lender', 'credit_builder'] as const
export type UserRole = (typeof USER_ROLES)[number]

export const ROLE_LABEL: Record<UserRole, string> = {
  borrower: 'Worker',
  lender: 'Lender',
  credit_builder: 'Credit-builder',
}

export const ROLE_SUB: Record<UserRole, string> = {
  borrower: 'Finish a shift, then take some of the pay you already earned',
  lender: 'Put in from £1 and aim to earn a small share of draw fees over 1–2 months. Illustrative. Capital at risk.',
  credit_builder: 'Build your Kalo score with simple habits',
}

/** Keep the old single goal column valid for the existing CHECK constraint. */
export function legacyGoalFromRoles(roles: readonly UserRole[]): 'invest' | 'credit' | 'save' | 'learn' {
  if (roles.includes('lender') && !roles.includes('borrower') && !roles.includes('credit_builder')) return 'invest'
  if (roles.includes('credit_builder') && !roles.includes('borrower')) return 'credit'
  if (roles.includes('borrower')) return 'credit'
  return 'learn'
}

export function rolesFromLegacyGoal(goal: string | null | undefined): UserRole[] {
  if (goal === 'invest') return ['lender']
  if (goal === 'credit') return ['borrower', 'credit_builder']
  if (goal === 'save') return ['borrower']
  if (goal === 'learn') return ['borrower', 'lender']
  return ['borrower', 'lender']
}

export function parseRoles(raw: string | null | undefined, fallbackGoal?: string | null): UserRole[] {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed)) {
        const roles = parsed.filter((r): r is UserRole => USER_ROLES.includes(r as UserRole))
        if (roles.length) return [...new Set(roles)]
      }
    } catch {
      /* fall through to the legacy goal */
    }
  }
  return rolesFromLegacyGoal(fallbackGoal)
}

export function hasRole(roles: readonly UserRole[], role: UserRole): boolean {
  return roles.includes(role)
}
