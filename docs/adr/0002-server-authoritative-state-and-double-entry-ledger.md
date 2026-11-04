# 0002 — Server-authoritative state on a double-entry ledger

- **Status:** Accepted, Nov 2026
- **Context:** Balances, Trust Scores, credit limits and schedules must be consistent, auditable and impossible for a client to tamper with. A bank-like product needs a ledger, not mutable balance columns.
- **Decision:**
  - Every money movement is a journal entry whose postings sum to zero per currency, stored in D1 with integer minor units.
  - Cached balances are updated in the same atomic batch, and an endpoint, tests and reconciliation check them against the postings.
  - The client gets a single `StateDTO`, and every mutation returns the new state.
  - The domain maths lives in `packages/shared` so client-side previews match the server exactly.
- **Consequences:** The client stays simple, and there is a single source of truth. Writes are heavier: each mutation is a multi-statement batch. Analytics can be rebuilt from postings.
