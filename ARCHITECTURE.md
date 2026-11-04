# Architecture

Kalo Capital is a monorepo with three workspaces. The **app** is a thin client: every balance, score, limit, schedule and projection is computed on the **API** and returned as a single `StateDTO`. The **shared** package holds the pure domain maths and the request and response contracts, so the client and server cannot drift apart.

```mermaid
flowchart LR
  subgraph Client["apps/mobile (Expo: iOS · Android · Web)"]
    UI[Screens / Expo Router] --> RQ[React Query cache]
    RQ --> AC[api.ts<br/>timeouts · retries · idempotency keys<br/>single-flight token refresh]
    AC --> SS[(expo-secure-store<br/>sessionStorage on web)]
  end
  subgraph Edge["Cloudflare Workers (apps/api)"]
    H[Hono router<br/>CORS · secure headers · rate limit · zod] --> S[Domain services]
    S --> L[Double-entry ledger]
    S --> P[Ports]
    P --> SB[Sandbox adapters]
    P -.-> PT[Partner template]
    CRON[Cron * * * * *] --> OB[Outbox dispatcher<br/>+ stuck-payment poller]
    CRON --> REC[Hourly reconciliation]
    WH[/webhooks/:provider<br/>HMAC verified/] --> S
  end
  D1[(D1 / SQLite)]
  AC -- HTTPS JSON --> H
  S --> D1
  OB --> P
  SB -- signed webhooks --> WH
  SH[packages/shared<br/>money · trust · credit · zod schemas · DTOs] -.-> Client
  SH -.-> Edge
```

## Request lifecycle (a money movement)

```mermaid
sequenceDiagram
  participant App
  participant API as Worker (Hono)
  participant DB as D1
  participant Prov as Provider port (sandbox)
  App->>API: POST /v1/me/wallet/deposits<br/>Idempotency-Key: uuid
  API->>DB: claim idempotency key (user, key, body hash)
  alt same key, same body, already done
    API-->>App: replay the stored response
  end
  API->>DB: one atomic batch: payment(pending) + payment_event + outbox msg + audit
  API->>Prov: submit (inline, via outbox message)
  alt provider OK
    API->>DB: CAS pending→settled + balanced journal entry
    API-->>App: 200 {result, message, state}
  else provider down (5xx / timeout)
    API-->>App: 202 payment pending
    Note over API,DB: cron retries outbox with backoff (30s, 60s, 2m… capped 1h)
  end
  Prov-->>API: webhook payment.settled (HMAC) — deduped by event id
  App->>API: GET /v1/me/state (polls every 2.5s while payments are pending)
```

## Key design points

| Concern                   | Approach                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Money**                 | Integers in minor units (pence), so there are no floats anywhere. Every movement is a **journal entry** whose **postings sum to zero** per currency. A `journal_entry_totals` check, the `/v1/me/ledger/check` endpoint and reconciliation all verify this. User accounts are `wallet`, `invested` and `credit`. System accounts include `promotions`, `interest_income`, `borrower_interest`, `payouts_in_flight` and `demo_reset`. |
| **Atomicity**             | Each user mutation reads a snapshot, decides, then commits **one D1 batch** that runs as a single transaction. A version compare-and-swap on the user row turns concurrent edits into a clean `conflict` that the client retries, never a double spend.                                                                                                                                                                              |
| **Idempotency**           | An `Idempotency-Key` is required on money endpoints and optional on the others. Keys are scoped per user and stored with a hash of the request body. The same key with the same body replays the stored response. The same key with a different body returns `409 idempotency_mismatch`. The app creates one key per user action and reuses it across retries.                                                                       |
| **Payment state machine** | `pending → processing → settled → reversed`, with `pending/processing → failed`. Every transition is a SQL compare-and-swap guarded by `sourcesOf(to)`, and each one is recorded in `payment_events`.                                                                                                                                                                                                                                |
| **Outbox**                | Provider calls are written as outbox messages in the same transaction as the payment. The dispatcher claims each message with a lease, retries it with jittered exponential backoff, and moves it to a dead-letter state after a set number of attempts. A poller resolves payments stuck in `processing` when a webhook never arrives.                                                                                              |
| **Webhooks**              | `POST /webhooks/:provider` checks the HMAC-SHA256 signature and a timestamp window, then dedupes by event id in `webhook_events`. It then applies the same guarded transitions, so an event that arrives late or out of order does nothing.                                                                                                                                                                                          |
| **Reconciliation**        | Runs hourly, or on demand through `/admin/reconciliation/run`. It compares ledger payments with the provider's own records and stores discrepancies in `reconciliation_items`.                                                                                                                                                                                                                                                       |
| **Ports and adapters**    | `domain/ports` defines `PaymentsProvider`, `AccountsProvider`, `KycProvider`, `LendingProvider`, `InvestmentsProvider` and `NotificationsProvider`, which are bundled together as a `ProviderBundle`. `adapters/sandbox` implements them for the demo. `adapters/partner-template` is the stub a licensed partner would fill in. `MONEY_PROVIDER` selects between them.                                                              |
| **Multi-currency**        | Currency is a column on accounts, postings and payments, and balancing is enforced per currency. GBP and USD are both modelled; only GBP is enabled today.                                                                                                                                                                                                                                                                           |
| **Simulation**            | A per-user simulated month (`sim_month`) drives interest, instalments, late payments and Trust Score history, so a demo can show 12 months in a minute. **Advance a month** is a normal idempotent mutation.                                                                                                                                                                                                                         |
| **Auth**                  | PBKDF2-SHA256 password hashing (100k iterations by default) and a 15-minute HS256 access JWT. 30-day refresh tokens are opaque, rotate on every use and are stored as hashes. Reusing an old refresh token revokes the whole session.                                                                                                                                                                                                |
| **Abuse limits**          | Workers Rate Limiting bindings allow 20 requests per minute on auth and 300 per minute on the API, with an in-memory fallback locally. Requests are validated by zod with strict schemas, and the API enforces body size limits.                                                                                                                                                                                                     |
| **Observability**         | Every response carries a request id. Logs are structured JSON. The audit log records security- and money-relevant actions with hashed IPs.                                                                                                                                                                                                                                                                                           |

## Mobile app

- **Navigation:** Expo Router with `Stack.Protected` guards. Signed-out users see `(auth)`. Users who have not finished onboarding see `onboarding`. Everyone else sees `(tabs)` (Home, Invest, Credit, Trust, Account) plus modal flows for deposit, withdraw, credit draw and opportunity detail.
- **Data:** React Query caches the single server `StateDTO`. Every mutation responds with the new state, which is written straight into the cache, so screens never compute money themselves. While payments are pending, the app polls. Retries only happen for retryable errors, with exponential backoff. The offline banner and `onlineManager` are driven by NetInfo.
- **Brand:** the colours, Inter type scale, glass cards, grid backdrop and logo paths are taken from the landing page (`kalo-capital`). The prototype banner is always visible.
- **Web:** a static SPA export. On screens 640px or wider it shows inside a phone frame. Pages uses `_redirects` for deep links.

## Scaling notes

See [ADR 0003](docs/adr/0003-d1-single-writer-and-scaling.md) and the load-test section of the README. In short, reads scale horizontally, while writes are serialised per D1 database. The next step is to shard by user id, or to move to a Durable Object per user for ledger writes.
