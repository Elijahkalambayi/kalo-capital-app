import type { Pence } from './money'
import type { RiskBand, Risk } from './types'

/**
 * Sample community opportunities. ALL FICTIONAL — invented names and figures
 * for demonstration only. No real businesses, people or partners.
 */
export interface Opportunity {
  id: string
  title: string
  borrower: string
  category: string
  location: string
  summary: string
  purpose: string
  target: Pence
  raisedSeed: Pence
  rate: number // target annual return
  term: number // months
  band: RiskBand
  emoji: string
}

export const OPPORTUNITIES: Opportunity[] = [
  {
    id: 'bakery-oven',
    title: 'New deck oven for a neighbourhood bakery',
    borrower: 'Rise & Crumb (fictional)',
    category: 'Small business',
    location: 'Peckham, London',
    summary: 'A two-person bakery wants a second oven to double its morning bake.',
    purpose: 'Equipment purchase. Repaid monthly from wholesale bread orders.',
    target: 450000,
    raisedSeed: 318000,
    rate: 0.062,
    term: 6,
    band: 'A',
    emoji: '🥖',
  },
  {
    id: 'solar-coop',
    title: 'Rooftop solar for a community hall',
    borrower: 'Hillside Community Energy (fictional)',
    category: 'Community energy',
    location: 'Sheffield',
    summary: 'Panels on a volunteer-run hall, repaid from lower energy bills.',
    purpose: 'Installation costs. Repaid from bill savings and export income.',
    target: 1200000,
    raisedSeed: 540000,
    rate: 0.055,
    term: 12,
    band: 'A',
    emoji: '☀️',
  },
  {
    id: 'cargo-bike',
    title: 'Electric cargo bikes for local deliveries',
    borrower: 'Pedal Parcel Co. (fictional)',
    category: 'Small business',
    location: 'Bristol',
    summary: 'A courier start-up adding three e-cargo bikes to its fleet.',
    purpose: 'Vehicle purchase. Repaid from delivery contracts.',
    target: 900000,
    raisedSeed: 270000,
    rate: 0.085,
    term: 9,
    band: 'B',
    emoji: '🚲',
  },
  {
    id: 'salon-refit',
    title: 'Accessible refit for a barbershop',
    borrower: 'Fade Lab (fictional)',
    category: 'Small business',
    location: 'Birmingham',
    summary: 'Step-free entrance and a second chair for a busy high-street barber.',
    purpose: 'Refurbishment. Repaid from increased bookings.',
    target: 600000,
    raisedSeed: 450000,
    rate: 0.079,
    term: 6,
    band: 'B',
    emoji: '💈',
  },
  {
    id: 'market-stall',
    title: 'Stock for a street-food market stall',
    borrower: 'Jollof Junction (fictional)',
    category: 'Sole trader',
    location: 'Manchester',
    summary: 'Seasonal stock and a gazebo for a weekend market trader.',
    purpose: 'Working capital. Higher risk: income varies with footfall.',
    target: 250000,
    raisedSeed: 95000,
    rate: 0.112,
    term: 3,
    band: 'C',
    emoji: '🍲',
  },
  {
    id: 'studio-gear',
    title: 'Recording kit for a youth music studio',
    borrower: 'Northside Sound (fictional)',
    category: 'Social enterprise',
    location: 'Leeds',
    summary: 'Microphones and interfaces for after-school music sessions.',
    purpose: 'Equipment. Repaid from studio hire. Newer organisation.',
    target: 350000,
    raisedSeed: 60000,
    rate: 0.124,
    term: 12,
    band: 'C',
    emoji: '🎙️',
  },
]

export const BAND_INFO: Record<RiskBand, { label: string; lateChance: number; desc: string }> = {
  A: { label: 'Lower risk', lateChance: 0, desc: 'Established, steady income. Lower target return.' },
  B: { label: 'Medium risk', lateChance: 0.08, desc: 'Growing business. Some chance of a late month.' },
  C: { label: 'Higher risk', lateChance: 0.18, desc: 'Newer or variable income. Higher chance of late months.' },
}

export function matchesRisk(band: RiskBand, risk: Risk | null): boolean {
  if (!risk) return true
  if (risk === 'cautious') return band === 'A'
  if (risk === 'balanced') return band !== 'C'
  return true
}

export function getOpp(id: string): Opportunity | undefined {
  return OPPORTUNITIES.find((o) => o.id === id)
}
