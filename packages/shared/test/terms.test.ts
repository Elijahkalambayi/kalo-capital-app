import { describe, expect, it } from 'vitest'
import {
  TERMS_CONTACT_EMAIL,
  TERMS_EFFECTIVE_LABEL,
  TERMS_OPERATOR_LABEL,
  TERMS_OPERATOR_LEGAL_NAME,
  TERMS_OPERATOR_PREFERRED_NAME,
  TERMS_SECTIONS,
  TERMS_SUMMARY,
  TERMS_VERSION,
  termsPlainText,
} from '../src'

describe('Terms & Conditions copy', () => {
  const text = termsPlainText()

  it('is versioned for December 2026 and stays in plain English', () => {
    expect(TERMS_VERSION).toBe('2026-12')
    expect(TERMS_EFFECTIVE_LABEL).toBe('December 2026')
    expect(TERMS_CONTACT_EMAIL).toBe('support@kalocapital.co.uk')
    expect(TERMS_SUMMARY.length).toBeGreaterThanOrEqual(4)
    expect(TERMS_SECTIONS.map((s) => s.id)).toEqual(['prototype', 'account', 'anytime-pay', 'kalo-pot', 'employer-privacy', 'operator'])
    expect(TERMS_OPERATOR_LEGAL_NAME).toBe('Elie Kaniki Kalambayi')
    expect(TERMS_OPERATOR_PREFERRED_NAME).toBe('Elijah Elie Kalambayi')
    expect(TERMS_OPERATOR_LABEL).toBe('Elie Kaniki Kalambayi (preferred name: Elijah Elie Kalambayi)')
  })

  it('states the prototype, regulator, fee, cap, and capital-at-risk rules', () => {
    expect(text).toMatch(/kalocapital\.co\.uk is currently a prototype/i)
    expect(text).toMatch(/simulated test money only/i)
    expect(text).toMatch(/No real funds move yet/i)
    expect(text).toMatch(/not authorised or regulated by the FCA, the SEC, or FINRA/i)
    expect(text).toMatch(/No finished shift means £0 unlocked/)
    expect(text).toMatch(/2%, (never more than|capped at) £2/)
    expect(text).toMatch(/never compounds like a payday loan/)
    expect(text).toMatch(/£25,000/)
    expect(text).toMatch(/hard-capped at 50%/)
    expect(text).toMatch(/hard cap is 75%/)
    expect(text).toMatch(/70% to lenders and 30% to Kalo/)
    expect(text).toMatch(/illustrative/)
    expect(text).toMatch(/Capital at risk/)
    expect(text).toMatch(/never guaranteed/)
    expect(text).toMatch(/support@kalocapital\.co\.uk/)
    expect(text).toContain('Elie Kaniki Kalambayi (preferred name: Elijah Elie Kalambayi)')
    expect(text).toMatch(/legal operator/)
    expect(text).toMatch(/© 2026 Elie Kaniki Kalambayi \(preferred name: Elijah Elie Kalambayi\)/)
  })
})
