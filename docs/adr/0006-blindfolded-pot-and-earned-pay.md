# 0006 — Blindfolded Kalo Pot, instant draws and earned pay

- **Status:** Accepted for the prototype, Dec 2026
- **Context:** The founder asked for anonymous (blindfolded) lending, an always-on liquidity pot with near-zero processing time, and a demo earned-wage-access flow. Lender screens must never receive borrower or employer PII.
- **Decision:**
  - The product is Anytime Pay funded by one shared Kalo Pot. Lender responses do not list individual loans or any worker PII.
  - A put-in enters `kalo_pot` and is described as a spread of anonymised worker draws. Target returns are estimates funded by flat access fees.
  - A worker links demo payroll or Open Banking. Pay unlocks only from completed shifts. The worker chooses a 25%, 50% or 75% cap over a Day, Week or Month window, pays a flat £2–£3 fee, and sees the payday deduction.
  - Demo payroll / Open Banking connectors collect no real credentials.
- **Consequences:** The prototype can show the full pot, draw and earned-pay journeys with test money. Live payroll, Open Banking and regulated safeguarding remain partner work.
