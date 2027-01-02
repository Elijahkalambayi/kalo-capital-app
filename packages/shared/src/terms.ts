/** Current Terms & Conditions version shown in the app and stored on signup. */
export const TERMS_VERSION = '2026-12'
export const TERMS_EFFECTIVE_LABEL = 'December 2026'
export const TERMS_CONTACT_EMAIL = 'support@kalocapital.co.uk'
export const TERMS_OPERATOR_LEGAL_NAME = 'Elie Kaniki Kalambayi'
export const TERMS_OPERATOR_PREFERRED_NAME = 'Elijah Elie Kalambayi'
/** Legal ID name first, with the preferred name clearly marked. */
export const TERMS_OPERATOR_LABEL = `${TERMS_OPERATOR_LEGAL_NAME} (preferred name: ${TERMS_OPERATOR_PREFERRED_NAME})`

export interface TermsSection {
  id: string
  title: string
  paragraphs: readonly string[]
}

/** Short, everyday-English points shown at the top of the Terms screen. */
export const TERMS_SUMMARY: readonly string[] = [
  'kalocapital.co.uk is a prototype. It uses simulated test money only. No real funds move yet.',
  'Kalo Capital is not authorised or regulated by the FCA, the SEC, or FINRA.',
  'Anytime Pay unlocks only after a completed, punch-verified shift. No finished shift means £0 unlocked.',
  'The standard draw fee is 2%, never more than £2. Regular users pay 1.5% (max £1.50) after 3 repaid draws. Active Kalo Pot lenders pay 1% (max £1). If both discounts apply, the lower rate is used. That fee does not grow over time like a payday loan. It comes off your next regular paycheck.',
  'If you Put In, your money goes into one private community pot. Lenders never see worker names or employers. Capital at risk. Any fee split shown is illustrative only and never guaranteed.',
]

export const TERMS_SECTIONS: readonly TermsSection[] = [
  {
    id: 'prototype',
    title: 'Prototype and test-money notice',
    paragraphs: [
      'kalocapital.co.uk is currently a prototype. It uses simulated test money only. No real funds move yet. The £100 you start with, wallet top-ups, Anytime Pay draws, and Kalo Pot deposits are all demo amounts.',
      'Kalo Capital is not authorised or regulated by the FCA, the SEC, or FINRA. This prototype does not offer real money, real credit, or a real investment. Never enter real bank or card details. Kalo will not ask for them here.',
      'Figures, fees, caps, and fee splits in the app are there so you can try the idea. They are not a live product offer.',
    ],
  },
  {
    id: 'account',
    title: 'Your account and roles',
    paragraphs: [
      'You create a demo account with an email and password. You can pick one or more roles: Get paid early (Borrower), Put money in (Lender), and Build credit.',
      'Get paid early is for people who want to Take Out verified earned pay before payday. Put money in is for people who want to add test money to the Kalo Pot. Build credit is a simple Kalo credit history based on demo repayments. You can change roles later in Profile.',
      'You must be honest with the details you enter. This is a demo, so the identity check is simulated. Do not use someone else’s details.',
    ],
  },
  {
    id: 'anytime-pay',
    title: 'How Anytime Pay works',
    paragraphs: [
      'Anytime Pay lets you draw some of the pay you have already earned, before payday. Earned pay unlocks only after a completed, punch-verified shift. If you did not punch in and out, that day pays £0 toward Anytime Pay. No finished shift means £0 unlocked.',
      'Tips and bonuses that are not in the verified punch data do not unlock early. They arrive in your regular paycheck, as usual.',
      'There are two responsible withdrawal caps. If your annualised pay is at or below the living-wage line of £25,000 a year, Anytime Pay is hard-capped at 50%. You cannot go above 50%. If your annualised pay is above £25,000 a year, the hard cap is 75%, and we still recommend keeping at least 50% for payday. You can always set a stricter personal cap, such as 25%. The lower of your personal cap and the hard cap is the one that applies.',
      'Each draw has a transparent fee. The standard rate is 2%, capped at £2. After 3 Anytime Pay takes are paid back on payday, regular users pay 1.5% (max £1.50). If you currently have money in the Kalo Pot, the fee is 1% (max £1). If both discounts apply, you get the lower rate. A small draw costs a few pence. The fee is illustrative for this prototype. It never compounds like a payday loan. The draw and the fee are repaid automatically from your next regular paycheck.',
    ],
  },
  {
    id: 'kalo-pot',
    title: 'How the Kalo Pot works',
    paragraphs: [
      'The Kalo Pot is one private, auto-diversified community pot. If you Put In, your test money is spread across many verified worker draws. Lenders never see worker names or employers. Workers never see who funded a draw.',
      'In this prototype, collected draw fees are split in an illustrative way: about 70% to lenders and 30% to Kalo. That split is an example only. It is never guaranteed. Target figures in the app are estimates, not promises.',
      'Capital at risk. If you Put In, you could get back less than you put in, including in a future live product. Do not treat any return as certain.',
    ],
  },
  {
    id: 'employer-privacy',
    title: 'Employer perk, privacy, and data',
    paragraphs: [
      'A workplace can offer Kalo as a staff perk. Pay still unlocks only after a punched shift. Repayment still comes off the regular paycheck. An employer may pay a perk fee so the cost does not fall heavily on workers. Linking work in this prototype is simulated. We do not collect real payroll passwords.',
      'We use your demo account details to run the prototype: sign-in, roles, simulated work links, and the test-money ledger. Lenders do not see worker names, employers, or contact details. You can export what this demo holds about you from Profile, or delete the account.',
      'Use Kalo only for the demo as intended. Do not try to break the app, scrape other people’s data, or pretend the test money is real. If something looks wrong, or you have a question, email support@kalocapital.co.uk.',
    ],
  },
  {
    id: 'operator',
    title: 'Who runs Kalo Capital',
    paragraphs: [
      `Kalo Capital and kalocapital.co.uk are run by ${TERMS_OPERATOR_LABEL}. He is the legal operator of this prototype.`,
      `The Kalo Capital name, app, and these Terms belong to ${TERMS_OPERATOR_LABEL}. © 2026 ${TERMS_OPERATOR_LABEL}. All rights reserved.`,
      `For questions about these Terms, your demo account, or the prototype, email ${TERMS_CONTACT_EMAIL}. The person responsible is ${TERMS_OPERATOR_LABEL}.`,
    ],
  },
]

export function termsPlainText(): string {
  return [
    TERMS_VERSION,
    TERMS_EFFECTIVE_LABEL,
    TERMS_CONTACT_EMAIL,
    TERMS_OPERATOR_LABEL,
    ...TERMS_SUMMARY,
    ...TERMS_SECTIONS.flatMap((s) => [s.title, ...s.paragraphs]),
  ].join('\n')
}
