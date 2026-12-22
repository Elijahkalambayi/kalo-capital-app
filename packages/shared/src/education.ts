export interface Lesson {
  id: string
  title: string
  body: string
}

/** Bite-sized lessons for the Learn tab and for tips next to in-app actions. */
export const LESSONS: readonly Lesson[] = [
  {
    id: 'caps',
    title: 'Your safety limit',
    body: 'If yearly pay is at or below the living-wage line, your safety limit is 50%. Above that line, your safety limit is 75%, and we still recommend keeping at least half for payday. You can always set your own lower limit. The lower of the two is the one that applies.',
  },
  {
    id: 'fee',
    title: 'A small fee, with a max of £2',
    body: 'Each time you take pay early, the fee is 2% of the amount, and never more than £2. A small amount costs a few pence. This is not a payday loan, and the fee does not grow over time.',
  },
  {
    id: 'pot',
    title: 'One private pot',
    body: 'Lenders put money into one Kalo Pot. Kalo spreads it across verified shifts. Private pot — nobody sees names or employers.',
  },
  {
    id: 'split',
    title: 'How lenders can earn a share',
    body: 'The small fees are split. About 70% is an illustrative share for lenders over 1 to 2 months. Kalo keeps about 30% to run the app. This is only an example. Returns are not guaranteed. Capital at risk.',
  },
  {
    id: 'punch',
    title: 'Pay unlocks after a finished shift',
    body: 'Anytime Pay only counts the base pay from a shift you clocked in and out of. If you did not finish the shift, that day pays £0. Tips and bonuses that are not on the clock arrive in your next regular paycheck.',
  },
  {
    id: 'credit',
    title: 'Simple habits for your Kalo score',
    body: 'Paying on time, keeping early pay modest, and checking this page each month are simple habits that help your Kalo score.',
  },
  {
    id: 'employer',
    title: 'A workplace perk',
    body: 'Employers can offer Anytime Pay as a workplace perk. Pay unlocks after a finished shift, it comes off payday, and the employer may pay a perk fee so workers are not left carrying the cost.',
  },
]

export function lessonById(id: string): Lesson {
  return LESSONS.find((l) => l.id === id) ?? LESSONS[0]!
}
