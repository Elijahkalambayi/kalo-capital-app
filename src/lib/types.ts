import type { Pence } from './money'

export type Goal = 'invest' | 'credit' | 'save' | 'learn'
export type Risk = 'cautious' | 'balanced' | 'adventurous'
export type RiskBand = 'A' | 'B' | 'C'

export interface Profile {
  name: string
  goal: Goal | null
  risk: Risk | null
  idCheck: 'none' | 'passed'
  onboarded: boolean
}

export type ActivityKind =
  | 'welcome'
  | 'deposit'
  | 'withdraw'
  | 'invest'
  | 'return'
  | 'late'
  | 'credit-approved'
  | 'credit-declined'
  | 'credit-draw'
  | 'credit-repay'
  | 'credit-missed'
  | 'month'
  | 'id'

export interface Activity {
  id: string
  month: number
  at: number // real timestamp
  kind: ActivityKind
  title: string
  detail?: string
  amount?: Pence // signed effect on wallet, if any
}

export interface Investment {
  id: string
  oppId: string
  principal: Pence
  rate: number // annual
  term: number // months
  startMonth: number
  monthsPaid: number
  principalReturned: Pence
  interestEarned: Pence
  lateMonths: number
  status: 'active' | 'completed'
}

export interface Instalment {
  n: number
  dueMonth: number
  amount: Pence
  paid: Pence
  status: 'upcoming' | 'paid' | 'paid-late' | 'missed'
  paidMonth?: number
}

export interface Drawdown {
  id: string
  principal: Pence
  apr: number
  term: number
  startMonth: number
  totalRepayable: Pence
  schedule: Instalment[]
  status: 'active' | 'repaid'
}

export interface CreditLine {
  status: 'none' | 'approved' | 'declined'
  limit: Pence
  apr: number
  decidedMonth: number
  decidedScore: number
  drawdowns: Drawdown[]
}

export interface ScorePoint {
  month: number
  score: number
}

export interface UserData {
  version: 1
  profile: Profile
  createdAt: number
  month: number // simulated months since sign-up
  wallet: Pence
  activity: Activity[]
  investments: Investment[]
  oppRaised: Record<string, Pence> // extra amount raised by this user's investments
  credit: CreditLine
  savingMonths: number[] // sim months in which the user deposited or invested
  scoreHistory: ScorePoint[]
  settings: { autopay: boolean; hideBalances: boolean }
}

export interface Account {
  id: string
  email: string
  salt: string
  hash: string
  createdAt: number
}
