# Partner integration guide

Kalo Capital is **not authorised by the FCA**. Before real customers or real money, the product needs either its own permissions or regulated partners. The likely partners are:

| Capability                                 | Typical partner type                               | Port                                   |
| ------------------------------------------ | -------------------------------------------------- | -------------------------------------- |
| Client money accounts, pay-ins and payouts | E-money institution or bank (BaaS)                 | `AccountsProvider`, `PaymentsProvider` |
| Identity and AML screening                 | KYC/AML vendor                                     | `KycProvider`                          |
| Credit underwriting and loan book          | FCA-authorised consumer lender                     | `LendingProvider`                      |
| P2P loan parts                             | FCA-authorised P2P platform operator (article 36H) | `InvestmentsProvider`                  |
| Email, push and SMS                        | Messaging provider                                 | `NotificationsProvider`                |

No real partner is named or integrated. The sandbox adapters (`apps/api/src/adapters/sandbox`) simulate all of these behind the same interfaces.

## How the seam works

```mermaid
flowchart LR
  S[Domain services] --> P{{ProviderBundle<br/>domain/ports}}
  P -->|MONEY_PROVIDER=sandbox| SB[adapters/sandbox]
  P -->|MONEY_PROVIDER=partner| PT[adapters/partner-template → your adapter]
  PT --> HC[httpClient: timeout · Idempotency-Key · error mapping]
  HC --> X[(Partner API)]
  X -- signed webhooks --> W[/POST /webhooks/partner/]
```

- **Domain code never imports an adapter.** `adapters/registry.ts` picks the bundle from `MONEY_PROVIDER`.
- **Money calls never run inside a database transaction.** The API first commits the payment (`pending`) together with an **outbox** message. The dispatcher then calls the partner, retries with backoff, and applies the result through guarded state transitions.
- If the partner adapter isn't configured (`assertConfigured()` throws), money endpoints return **503 `provider_unavailable` before writing anything**.

## Steps

1. **Copy the template.** Run `cp -r apps/api/src/adapters/partner-template apps/api/src/adapters/<name>` and register it in `adapters/registry.ts`.
2. **Configure credentials.** Add `PARTNER_API_BASE_URL`, `PARTNER_API_KEY` and `PARTNER_WEBHOOK_SECRET` to `.dev.vars` locally. In production, set them with `wrangler secret put`. Never commit them.
3. **Implement each method**, keeping these invariants:
   - Forward our `idempotencyKey` on every mutating call. `httpClient` sends it as `Idempotency-Key`.
   - Use integer minor units and ISO-4217 currency on the wire.
   - Return the partner's id as `externalRef` / `reference`, which we persist.
   - Map errors as follows. Timeouts, 429 and 5xx become `ProviderUnavailableError`, which is retried. Any other 4xx becomes `ProviderRejectedError`, which is final, so the payment becomes `failed`.
   - Leave `createCollection` / `createPayout` in `processing` when the partner settles asynchronously. The webhook or the poller then finishes it.
4. **Webhooks.** Implement `parseWebhook(headers, rawBody)`:
   - Verify the partner's signature over the **raw body** with a constant-time compare and a timestamp tolerance. `webhookSignature.ts` in the sandbox adapter is the reference.
   - Normalise events to `payment.processing | payment.settled | payment.failed | payment.reversed`, keeping the partner's event id.
   - Point the partner at `POST https://<api>/webhooks/partner`. Events are deduped by id, and events that arrive out of order are ignored by the state machine.
5. **Statements and reconciliation.** Implement `listTransactions` and `getSafeguardedBalance`. The hourly reconciliation compares these with the ledger and records mismatches. A healthy run has zero discrepancies.
6. **Contract tests.** `apps/api/test/contracts` runs the same behavioural suite against any adapter. Add yours and run it against the partner's sandbox: `npm test -w @kalo/api`.
7. **Switch over.** Set `MONEY_PROVIDER=partner` in `wrangler.jsonc` vars for a staging environment first. Run the E2E suite, then reconcile.

## Checklist before going live

- [ ] Regulatory permissions or an appointed-representative arrangement are confirmed. Safeguarding is in place for client money.
- [ ] The prototype banner and the welcome copy have been replaced with approved financial promotions, signed off under the FCA's promotions rules (s21 FSMA).
- [ ] Consumer Duty outcomes are tested. Credit affordability checks meet CONC, using bureau data from the lender. P2P appropriateness checks and investor categorisation are done.
- [ ] Real KYC and AML screening, sanctions monitoring and a fraud vendor are in place.
- [ ] Secrets are rotated, the admin token is limited to an access-controlled network (for example Cloudflare Access), and alerting is set up on outbox dead letters and reconciliation discrepancies.
- [ ] A penetration test and a DPIA are complete, and data retention matches the regulations.
