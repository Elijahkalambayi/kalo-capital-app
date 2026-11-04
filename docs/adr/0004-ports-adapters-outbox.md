# 0004 — Ports and adapters, transactional outbox, webhook state machine

- **Status:** Accepted, Nov 2026
- **Context:** Real money will move through regulated partners we haven't chosen yet. Their calls are slow and unreliable and settle asynchronously. A crash between "charge the provider" and "write our ledger" must never lose or duplicate money.
- **Decision:**
  - Domain code depends only on `domain/ports`. A sandbox adapter simulates every capability, including declines, outages and asynchronous settlement. A partner template documents the contract (see PARTNER_INTEGRATION.md).
  - Provider calls are written to an **outbox** in the same transaction as the `pending` payment. They are sent inline when possible and otherwise retried by the cron dispatcher with backoff and dead-lettering.
  - Outcomes arrive by direct response, a signed webhook or the polling fallback. All three apply the same compare-and-swap transitions of the payment state machine, so they are idempotent and safe in any order.
  - Hourly reconciliation compares the ledger with the provider's statement.
- **Consequences:** More moving parts, all covered by tests (outbox, webhooks, reconciliation, contracts). Users can see `processing` states, and the app polls while a payment is pending.
