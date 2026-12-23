# 0006 — Blindfolded Kalo Pot, instant draws and earned pay

- **Status:** Accepted for the prototype, Dec 2026
- **Context:** The founder asked for anonymous (blindfolded) lending, an always-on liquidity pot with near-zero processing time, and a demo earned-wage-access flow. Lender screens must never receive borrower or employer PII.
- **Decision:**
  - The product is Anytime Pay funded by one shared Kalo Pot. Lender responses do not list individual loans or any worker PII.
  - A put-in enters `kalo_pot` and is described as a spread of anonymised worker draws. About 70% of collected draw fees is an illustrative lender share over 1 to 2 months. Kalo keeps the rest. Returns are not guaranteed.
  - A worker links demo payroll or Open Banking. Pay unlocks only from punch-verified base shift wages. Tips and bonuses wait for payday.
  - Annualized pay at or below the living-wage line has a 50% hard cap. Above that line the hard cap is 75%, with a recommendation not to take more than 50% of daily or weekly earnings. An optional stricter cap can always be set. Effective cap = min(mandatory, optional).
  - The standard Anytime Pay fee is 2% of the amount, never more than £2. After 3 Anytime Pay takes have been paid back on payday, the regular-user fee is 1.5% (max £1.50). While the person has money in the Kalo Pot, the fee is 1% (max £1). If both discounts apply, the lower rate is used. User-facing screens show the person's own pot balance, never the total pot size.
  - Demo payroll / Open Banking connectors collect no real credentials.
- **Consequences:** The prototype can show the full pot, draw and earned-pay journeys with test money. Live payroll, Open Banking and regulated safeguarding remain partner work.
