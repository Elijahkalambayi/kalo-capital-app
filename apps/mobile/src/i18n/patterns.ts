/**
 * English sentences from shared code or the server that contain changing parts
 * (amounts, counts, names). The key is the sentence with {{1}}, {{2}}… in place
 * of those parts, and it must exist in every locale file.
 */
const money = '([+−-]?£[0-9,]+(?:[.][0-9]{2})?)'

const rows: [RegExp, string][] = [
  [/^Spread across (\d+) verified shift draws?(?: · about (.+) each)?$/, 'Spread across {{1}} verified shift draws · about {{2}} each'],
  [new RegExp(`^From ${money}$`), 'From {{1}}'],
  [/^(.+) · no fee$/, '{{1}} · no fee'],
  [new RegExp(`^(.+) · ${money} fee$`), '{{1}} · {{2}} fee'],
  [/^(.+) · ([\d.]+)% fee$/, '{{1}} · {{2}}% fee'],
  [/^(.+) · fee applies$/, '{{1}} · fee applies'],
  [/^Keep the CSV to (\d+) shift rows\.$/, 'Keep the CSV to {{1}} shift rows.'],
  [
    new RegExp(`^On ${money} an hour and (\\d+(?:\\.\\d+)?) hours a week, a typical shift is about ${money}\\.$`),
    'On {{1}} an hour and {{2}} hours a week, a typical shift is about {{3}}.',
  ],
  [
    /^Your Anytime Pay hard cap is (\d+)%\. That is the most you can take before payday\.$/,
    'Your Anytime Pay hard cap is {{1}}%. That is the most you can take before payday.',
  ],
  [
    new RegExp(`^A first buffer target on this pay is ${money}\\. Small amounts still count\\.$`),
    'A first buffer target on this pay is {{1}}. Small amounts still count.',
  ],
  [
    new RegExp(
      `^A ${money} bill shows up mid-week\\. You have just finished a (\\d+(?:\\.\\d+)?)-hour shift worth ${money} at ${money} an hour\\. What is the steadiest move\\?$`,
    ),
    'A {{1}} bill shows up mid-week. You have just finished a {{2}}-hour shift worth {{3}} at {{4}} an hour. What is the steadiest move?',
  ],
  [
    new RegExp(`^Take up to ${money} \\(half the shift\\) if you need it, and leave the rest for payday$`),
    'Take up to {{1}} (half the shift) if you need it, and leave the rest for payday',
  ],
  [
    new RegExp(`^Half of this shift is ${money}\\. That can cover a ${money} bill without emptying payday\\. Your hard cap is (\\d+)%\\.$`),
    'Half of this shift is {{1}}. That can cover a {{2}} bill without emptying payday. Your hard cap is {{3}}%.',
  ],
  [new RegExp(`^Take the maximum ${money} right now$`), 'Take the maximum {{1}} right now'],
  [
    new RegExp(`^You can take up to (\\d+)%, but maxing a shift leaves less for rent week\\. Cover the ${money} bill, then stop\\.$`),
    'You can take up to {{1}}%, but maxing a shift leaves less for rent week. Cover the {{2}} bill, then stop.',
  ],
  [new RegExp(`^Skip Anytime Pay and use a typical high-cost payday loan for ${money}$`), 'Skip Anytime Pay and use a typical high-cost payday loan for {{1}}'],
  [
    new RegExp(
      `^A typical high-cost payday loan on ${money} could cost about ${money} in fees\\. Anytime Pay on the same amount is a small capped fee, and this is still educational info only\\.$`,
    ),
    'A typical high-cost payday loan on {{1}} could cost about {{2}} in fees. Anytime Pay on the same amount is a small capped fee, and this is still educational info only.',
  ],
  [
    new RegExp(`^This week's pay is about ${money}\\. Rent week is coming\\. How much should still be waiting on payday\\?$`),
    "This week's pay is about {{1}}. Rent week is coming. How much should still be waiting on payday?",
  ],
  [new RegExp(`^Keep at least ${money} \\(half\\) for payday$`), 'Keep at least {{1}} (half) for payday'],
  [
    new RegExp(
      `^Half of ${money} is ${money}\\. (Your hard cap is 75%, but 50% is the recommended ceiling so rent week is covered\\.|On your living-wage tier the 50% cap is mandatory, so this is also the hard limit\\.)$`,
    ),
    'Half of {{1}} is {{2}}. {{3}}',
  ],
  [
    new RegExp(`^Keeping only a quarter of ${money} leaves about ${money} for payday\\. That is tight for rent week\\.$`),
    'Keeping only a quarter of {{1}} leaves about {{2}} for payday. That is tight for rent week.',
  ],
  [new RegExp(`^Build a first ${money} buffer$`), 'Build a first {{1}} buffer'],
  [
    new RegExp(`^You want a first cash buffer of ${money} on ${money} a week\\. What pace fits this pay\\?$`),
    'You want a first cash buffer of {{1}} on {{2}} a week. What pace fits this pay?',
  ],
  [new RegExp(`^Move ${money} a week from the buffer slice of your budget$`), 'Move {{1}} a week from the buffer slice of your budget'],
  [
    new RegExp(`^On this pay, a weekly buffer slice of ${money} gets you toward ${money} without raiding rent money\\.$`),
    'On this pay, a weekly buffer slice of {{1}} gets you toward {{2}} without raiding rent money.',
  ],
  [
    new RegExp(`^A first buffer of ${money} is built from small weekly amounts on the pay you have now\\.$`),
    'A first buffer of {{1}} is built from small weekly amounts on the pay you have now.',
  ],
  [new RegExp(`^Put ${money} into the Kalo Pot$`), 'Put {{1}} into the Kalo Pot'],
  [
    new RegExp(`^You are thinking of putting ${money} of test money into the Kalo Pot\\. What should you remember\\?$`),
    'You are thinking of putting {{1}} of test money into the Kalo Pot. What should you remember?',
  ],
  [
    new RegExp(
      `^Putting in ${money} is allowed from £1\\. Lender returns are illustrative only, never guaranteed, and capital is at risk\\. This prototype uses test money\\.$`,
    ),
    'Putting in {{1}} is allowed from £1. Lender returns are illustrative only, never guaranteed, and capital is at risk. This prototype uses test money.',
  ],
  [/^Complete the simulated identity check for \+(\d+) points\.$/, 'Complete the simulated identity check for +{{1}} points.'],
  [
    /^Pay your (\d+) missed instalments?: each one costs (\d+) points until it is paid\.$/,
    'Pay your {{1}} missed instalments: each one costs {{2}} points until it is paid.',
  ],
  [/^You saved or invested in (\d+) of the last (\d+) months\.$/, 'You saved or invested in {{1}} of the last {{2}} months.'],
  [/^(\d+) months? old\. Full marks at (\d+) months\.$/, '{{1}} months old. Full marks at {{2}} months.'],
  [/^(\d+) on time, (\d+) late, (\d+) currently missed \(of (\d+) due\)\.$/, '{{1}} on time, {{2}} late, {{3}} currently missed (of {{4}} due).'],
  [
    /^Save in (\d+) more months? within a (\d+)-month window to max out saving consistency\.$/,
    'Save in {{1}} more months within a {{2}}-month window to max out saving consistency.',
  ],
  [/^Kalo score (\d+) is below the minimum of (\d+)\.$/, 'Kalo score {{1}} is below the minimum of {{2}}.'],
  [/^Kalo score (\d+) falls in the (\d+)\+ band\.$/, 'Kalo score {{1}} falls in the {{2}}+ band.'],
  [new RegExp(`^Amount must be more than (.+)0\\.$`), 'Amount must be more than {{1}}0.'],
  [/^Keep it under (\d+) characters\.$/, 'Keep it under {{1}} characters.'],
  [/^Use at least (\d+) characters\.$/, 'Use at least {{1}} characters.'],
  [/^You can set your own lower limit up to (\d+)%\.$/, 'You can set your own lower limit up to {{1}}%.'],
  [new RegExp(`^The minimum deposit is ${money}\\.$`), 'The minimum deposit is {{1}}.'],
  [new RegExp(`^The maximum single deposit is ${money}\\.$`), 'The maximum single deposit is {{1}}.'],
  [new RegExp(`^The minimum withdrawal is ${money}\\.$`), 'The minimum withdrawal is {{1}}.'],
  [new RegExp(`^The minimum drawdown is ${money}\\.$`), 'The minimum drawdown is {{1}}.'],
  [new RegExp(`^The minimum put-in is ${money}\\.$`), 'The minimum put-in is {{1}}.'],
  [new RegExp(`^The minimum top-up is ${money}\\.$`), 'The minimum top-up is {{1}}.'],
  [new RegExp(`^The minimum for this listing is ${money}\\.$`), 'The minimum for this listing is {{1}}.'],
  [new RegExp(`^The smallest amount you can take is ${money}\\.$`), 'The smallest amount you can take is {{1}}.'],
  [new RegExp(`^Your wallet can hold up to ${money} of test money\\.$`), 'Your wallet can hold up to {{1}} of test money.'],
  [new RegExp(`^This would take your wallet over the ${money} cap\\.$`), 'This would take your wallet over the {{1}} cap.'],
  [new RegExp(`^You have ${money} in your wallet\\.$`), 'You have {{1}} in your wallet.'],
  [new RegExp(`^You have ${money} available to withdraw\\.$`), 'You have {{1}} available to withdraw.'],
  [new RegExp(`^You have ${money} available to put in\\.$`), 'You have {{1}} available to put in.'],
  [new RegExp(`^You have ${money} available to lend\\.$`), 'You have {{1}} available to lend.'],
  [new RegExp(`^You need ${money} in your wallet for this instalment\\.$`), 'You need {{1}} in your wallet for this instalment.'],
  [new RegExp(`^You need ${money} in your wallet to settle\\.$`), 'You need {{1}} in your wallet to settle.'],
  [new RegExp(`^You can take up to ${money} of earned pay for this (.+)\\.$`), 'You can take up to {{1}} of earned pay for this {{2}}.'],
  [new RegExp(`^Your limit is ${money}\\.$`), 'Your limit is {{1}}.'],
  [
    /^Your own lower limit is now (\d+)% of finished (.+) shifts\. The lower of this and your (\d+)% safety limit applies\.$/,
    'Your own lower limit is now {{1}}% of finished {{2}} shifts. The lower of this and your {{3}}% safety limit applies.',
  ],
  [new RegExp(`^Demo reset\\. ${money} test money is back in your wallet\\.$`), 'Demo reset. {{1}} test money is back in your wallet.'],
  [new RegExp(`^Approved for up to ${money} at ([\\d.]+%) APR\\.$`), 'Approved for up to {{1}} at {{2}} APR.'],
  [new RegExp(`^Paid ${money}\\. Your drawdown is fully repaid\\.$`), 'Paid {{1}}. Your drawdown is fully repaid.'],
  [new RegExp(`^Paid instalment (\\d+) \\(${money}\\)\\.$`), 'Paid instalment {{1}} ({{2}}).'],
  [new RegExp(`^Only ${money} is left to fund on this loan\\.$`), 'Only {{1}} is left to fund on this loan.'],
  [new RegExp(`^Your ${money} test deposit did not go through\\.$`), 'Your {{1}} test deposit did not go through.'],
  [
    new RegExp(`^Your ${money} deposit is processing\\. It will appear in your wallet shortly\\.$`),
    'Your {{1}} deposit is processing. It will appear in your wallet shortly.',
  ],
  [
    new RegExp(`^Your ${money} withdrawal is processing\\. The money is reserved meanwhile\\.$`),
    'Your {{1}} withdrawal is processing. The money is reserved meanwhile.',
  ],
  [
    new RegExp(`^The withdrawal of ${money} failed and the money is back in your wallet\\.$`),
    'The withdrawal of {{1}} failed and the money is back in your wallet.',
  ],
  [new RegExp(`^Welcome to (.+)\\.$`), 'Welcome to {{1}}.'],
  [new RegExp(`^${money} from the demo money service$`), '{{1}} from the demo money service'],
  [new RegExp(`^${money} test money added to your wallet$`), '{{1}} test money added to your wallet'],
  [new RegExp(`^Fresh start with ${money} test money$`), 'Fresh start with {{1}} test money'],
  [new RegExp(`^${money} is overdue\\. Repay it to stop the Kalo score penalty\\.$`), '{{1}} is overdue. Repay it to stop the Kalo score penalty.'],
  [/^Lent to (.+)$/, 'Lent to {{1}}'],
  [/^Paid into (.+)$/, 'Paid into {{1}}'],
  [/^Missed instalment (\d+)$/, 'Missed instalment {{1}}'],
  [/^Moved to (.+)$/, 'Moved to {{1}}'],
  [/^Repaid instalment (\d+)$/, 'Repaid instalment {{1}}'],
  [/^Autopay: instalment (\d+)$/, 'Autopay: instalment {{1}}'],
  [/^Shift · (.+)$/, 'Shift · {{1}}'],
  [/^Day (\d+) · (.+)$/, 'Day {{1}} · {{2}}'],
  [/^Loan #(.+) · R(\d+)$/, 'Loan #{{1}} · R{{2}}'],
  [/^Loan #(.+)$/, 'Loan #{{1}}'],
]

export const PATTERN_ROWS = rows
