# 0007 — Employer invite codes and the pilot portal

- **Status:** Accepted for the prototype, Dec 2026
- **Context:** Real-world Anytime Pay needs a way to verify a worker's job. The first 1–5 UK employers need a lightweight pilot path before unified payroll and rota APIs.
- **Decision:**
  - Workers connect a job with an employer invite code or a matching work email. Demo employers `KALO-DEMO` (Northgate Logistics Ltd) and `APEX-LON` (Apex Hospitality Group) are pre-seeded.
  - A signed-in founder can open an in-app Employer Pilot Portal to share the invite code, see linked staff, sync sample shifts or upload a CSV (`email,date,hours,hourly_rate`), and download a payday deduction sheet.
  - Payroll and rota names (Deputy, Xero, Sage, BrightPay, Planday, ADP) are shown only as an API connector preview. Open Banking remains a later path for workers whose employer has not joined.
  - All employer and payroll connections stay simulated. The portal never shows Kalo Pot size, liquidity or utilisation.
- **Consequences:** The prototype can demo job linking and payday deductions with test data. Live partner APIs remain future work.
