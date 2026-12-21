export interface Lesson {
  id: string
  title: string
  body: string
}

/** Bite-sized lessons for the Learn tab and for tips next to in-app actions. */
export const LESSONS: readonly Lesson[] = [
  {
    id: 'caps',
    title: 'Two Anytime Pay caps',
    body: 'If annual pay is at or below the living-wage line, Anytime Pay is hard-capped at 50%. Above that line the hard cap is 75%, and we still recommend keeping at least half for payday. You can always choose a stricter optional cap. The lower of the two caps is the one that applies.',
  },
  {
    id: 'fee',
    title: 'A small fee, with a cap',
    body: 'Each draw costs 2% of the amount, and never more than £2. A small pull costs a few pence. This is not compounding interest that grows over time.',
  },
  {
    id: 'pot',
    title: 'One shared pot',
    body: 'Lenders put money into one Kalo Pot. Kalo spreads it across many verified worker draws. Lenders never see a worker’s name or employer.',
  },
  {
    id: 'split',
    title: 'How lender returns work',
    body: 'Fees collected by the pot are split. About 70% is an illustrative target for lenders over 1 to 2 months. Kalo keeps the rest to run the app. Returns are not guaranteed. Capital at risk.',
  },
  {
    id: 'punch',
    title: 'Only punched shifts unlock pay',
    body: 'Instant Anytime Pay counts punch-verified base shift wages only. If you did not punch in and out, that day pays £0. Tips and bonuses that are not in punch data arrive in your next regular paycheck.',
  },
  {
    id: 'credit',
    title: 'Credit-building habits',
    body: 'Paying on time, keeping draws modest, and checking your Kalo credit profile each month are simple habits that build a steadier history.',
  },
  {
    id: 'employer',
    title: 'An employer perk',
    body: 'Employers can offer Kalo as a staff perk. Pay unlocks after a punched shift, repayment comes off the final paycheck, and the employer may pay a perk fee so the cost does not fall heavily on workers.',
  },
]

export function lessonById(id: string): Lesson {
  return LESSONS.find((l) => l.id === id) ?? LESSONS[0]!
}
