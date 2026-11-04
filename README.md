# Kalo Capital — app prototype

> **Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered.**

Kalo Capital lets people in the UK back small businesses through P2P investing from £1, get fair credit, and build a **behavioural Trust Score (0–100)** based on what they actually do with money. This repo is an investor-demo prototype: a React Native (Expo) app on iOS, Android and web, backed by a Cloudflare Workers + D1 API with a real double-entry ledger. All money is simulated, and the app never asks for or accepts bank or card details.

| Part                             | Path              | Stack                                                                                     |
| -------------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| Mobile app (iOS / Android / web) | `apps/mobile`     | Expo SDK 58, Expo Router, React Native 0.88, TypeScript, React Query, expo-secure-store   |
| API                              | `apps/api`        | Cloudflare Workers, Hono, D1 (SQLite), zod                                                |
| Shared domain + contracts        | `packages/shared` | Money in minor units, Trust Score, credit and investing models, zod request schemas, DTOs |

**Web preview:** https://kalo-capital-app.pages.dev. This is the static Expo web export, talking to the deployed API at **https://kalo-capital-api.kalocapital.workers.dev** (Workers + D1, sandbox provider, test money only). Sign-up works end to end on the preview (see _Deploying_).

See [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [docs/PARTNER_INTEGRATION.md](docs/PARTNER_INTEGRATION.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/adr](docs/adr).

## Quick start (one command)

Requires Node ≥ 20.19 (CI uses 24).

```bash
npm install
npm run dev
```

`npm run dev` will:

1. Generate `apps/api/.dev.vars` with random local secrets if it is missing. Secret values are never printed.
2. Apply D1 migrations to a local SQLite database.
3. Start the API on **http://localhost:8787**, with a local cron ticker that drives outbox retries and payment polling.
4. Start Expo. Then either:
   - press **w** to open the web app on http://localhost:8081, or
   - scan the QR code with **Expo Go** on a phone on the same Wi-Fi.

On a phone, the app finds the API at `http://<your-computer-ip>:8787` automatically. To override this, set `EXPO_PUBLIC_API_URL` (see [`.env.example`](.env.example)).

### Try it

Sign up with any email and a 10+ character password. You start with **£100 of test money**. From there:

- **Onboarding:** enter your name, goal and risk comfort, then pass a simulated identity check.
- **Home:** see your wallet, Trust Score gauge, credit and portfolio summaries, and recent activity. Use **Advance a month** to fast-forward the simulation.
- **Invest:** back a business from £1, preview projected interest, and follow your portfolio, repayments and late payments as months pass.
- **Credit:** check eligibility, which is based on your Trust Score. Approved users can draw £5 up to their limit over 3 or 6 months, see the full schedule, then repay or settle early.
- **Trust:** see the score breakdown by factor, your history chart and tips to improve.
- **Account:** edit your profile, turn autopay on or off, hide balances, export your data as JSON, verify your own ledger, reset the demo, log out or delete your account.

#### Sandbox magic values

| Input                                     | Result                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Deposit or withdraw **£13.13**            | Declined by the simulated provider. The payment ends as `failed`, and a withdrawal is refunded to the wallet.                                                            |
| Deposit or withdraw **£66.66**            | One-off provider outage. The payment stays `processing`, and the outbox retries it with backoff (about 30–60s) until it settles. It is never lost and never moved twice. |
| Legal name containing **"reject"**        | The identity check fails. You can retry with another name.                                                                                                               |
| Legal name containing **"sanction test"** | The identity check goes to manual review.                                                                                                                                |

Credit tiers are worked out on the server from your Trust Score:

| Trust Score | Limit | APR   |
| ----------- | ----- | ----- |
| 80+         | £350  | 6.9%  |
| 65+         | £200  | 9.9%  |
| 50+         | £100  | 14.9% |
| 35+         | £50   | 19.9% |

## Scripts

| Command                              | What it does                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                        | Starts the API, the cron ticker and the Expo dev server                                                                    |
| `npm run check`                      | Runs typecheck, ESLint, the Prettier check and all unit/integration tests (the same as CI)                                 |
| `npm test`                           | Runs the shared tests plus the API Vitest suite (running on workerd + D1 through `@cloudflare/vitest-plugin`)              |
| `npm run test:e2e`                   | Runs the isolated API, a web build and headless Playwright at 390×844, and writes screenshots to `apps/mobile/screenshots` |
| `npm run loadtest`                   | Runs an autocannon load test against an isolated local API and writes results to `docs/loadtest-results.json`              |
| `npm run export:web -w @kalo/mobile` | Static web export to `apps/mobile/dist`, then checks `_redirects` and the banner                                           |
| `npm run doctor -w @kalo/mobile`     | Runs `expo-doctor`                                                                                                         |

## Test results (local, 4 Nov 2026)

- **Static checks:** `tsc` passes in all workspaces, ESLint reports 0 warnings, Prettier is clean, and `npx expo-doctor` passes 20/20 checks.
- **API + shared:** Vitest passes 77/77 API tests and 23/23 shared tests. It covers ledger invariants, concurrent spend, idempotency replay and conflicts, auth and refresh rotation, lending, webhooks with signature checks, the outbox, reconciliation and adapter contracts.
- **E2E (Playwright, 390×844):** 22/22 steps pass. They cover sign-up validation, sign-up, onboarding (a rejected ID check, then a pass), the dashboard, a declined deposit, an outage deposit settled by an outbox retry, a withdrawal with validation, investing with the £1 minimum, advancing a month, credit (apply, draw, repay, settle), Trust, hide balances, the ledger self-check, reset, log out, a failed log-in followed by a successful one, a reload keeping the session, offline mode, account deletion, the desktop phone frame, and the API-unreachable state.

## Load test (honest numbers)

These numbers come from `npm run loadtest`, using autocannon with 50 connections for 15s per scenario and 120 users. They were measured on a local `wrangler dev` (workerd + SQLite) on an 8-vCPU box.

| Scenario                                                         | Avg req/s | p50      | p99      | Errors |
| ---------------------------------------------------------------- | --------- | -------- | -------- | ------ |
| `GET /health` (no DB)                                            | 712       | 64 ms    | 175 ms   | 0      |
| `GET /v1/me/state` (authenticated, ~12 queries)                  | 322       | 146 ms   | 280 ms   | 0      |
| `POST` £1 deposit/withdraw (idempotency + balanced ledger batch) | 39        | 1,240 ms | 1,531 ms | 0      |

After the run, the ledger self-check balanced across 374 accounts with 0 unbalanced entries.

**Limitation:** writes are limited by SQLite's single writer. Every money movement is one atomic D1 batch that runs one at a time per database. A single production D1 database has the same single-writer primary, so its limit for writes per second is in the same order of magnitude. Reads scale out through D1 read replicas and Workers. The way to scale writes is to shard users across D1 databases (the user ID is already on every row) or to move the ledger to a Durable Object per user. See [ADR 0003](docs/adr/0003-d1-single-writer-and-scaling.md). These numbers are useful for spotting regressions, not for capacity planning.

## Deploying

### Web preview: Cloudflare Pages (`kalo-capital-app`)

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=https://kalo-capital-api.kalocapital.workers.dev npm run export:web
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npx wrangler pages deploy dist --project-name kalo-capital-app --branch main
```

`public/_redirects` (`/* /index.html 200`) gives the SPA a fallback. `public/_headers` sets security headers. On screens 640px or wider, the web build shows the app inside a phone frame.

### API: Workers + D1 (deployed)

The API is live at **https://kalo-capital-api.kalocapital.workers.dev** (first deployed 4 Nov 2026):

| Item                | Value                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker script       | `kalo-capital-api` (workers.dev route on, previews off, cron `* * * * *` for the outbox, polling and reconciliation)                         |
| workers.dev account | `kalocapital.workers.dev`                                                                                                                    |
| D1 database         | `kalo-capital-db` (`7d3fdc61-93b7-4a46-af30-9fb68c3fe4f3`), migrations `0001` and `0002` applied and recorded in `d1_migrations`             |
| Vars                | As in `wrangler.jsonc`: `MONEY_PROVIDER=sandbox`, `SANDBOX_SETTLEMENT=instant`, `CORS_ORIGINS` includes `https://kalo-capital-app.pages.dev` |
| CORS                | The listed origins plus any `https://<hash>.kalo-capital-app.pages.dev` preview (regex in `src/http/app.ts`)                                 |
| Secrets             | `JWT_SECRET`, `SANDBOX_WEBHOOK_SECRET`, `IP_HASH_SALT`, `ADMIN_TOKEN`: random 32-byte hex, set as secret bindings, never committed           |

How it was deployed: the bundle was built locally with `npx wrangler deploy --dry-run --outdir dist --minify` (no auth needed) and uploaded with the Cloudflare API (multipart `PUT /accounts/{id}/workers/scripts/kalo-capital-api` with `main_module`, `compatibility_date`, `compatibility_flags`, the D1, rate-limit, var and secret bindings), followed by `POST .../subdomain` (enabled) and `PUT .../schedules`. The migrations were applied in order through the D1 `query` endpoint. This route was used because the available wrangler token only has Pages permissions.

To redeploy with wrangler instead, use a token with the permissions below. `wrangler.jsonc` already holds the real `database_id`:

```bash
cd apps/api
npx wrangler d1 migrations apply DB --remote   # only new migrations; 0001-0002 are recorded as applied
npx wrangler deploy                            # keeps existing secrets
# rotate a secret: npx wrangler secret put JWT_SECRET   (rotating JWT_SECRET logs everyone out)
```

Check it: `curl https://kalo-capital-api.kalocapital.workers.dev/health`, and `npm run test:e2e:live -w @kalo/mobile` signs up a throwaway user on the live preview, checks the £100 test wallet and deletes the account.

The API token needs these permissions: **Account → Workers Scripts → Edit**, **Account → D1 → Edit** and **Account → Cloudflare Pages → Edit**.

### Native builds: EAS

Profiles are in [`apps/mobile/eas.json`](apps/mobile/eas.json): `development`, `preview` (an internal APK or ad-hoc IPA) and `production`.

```bash
npm i -g eas-cli
cd apps/mobile
eas login
eas init                       # links the project and writes the projectId into app.json
eas build --profile preview --platform android   # installable APK for testers
eas build --profile preview --platform ios       # needs an Apple Developer account
eas build --profile production --platform all
eas submit --profile production --platform ios|android
```

- **Apple:** you need the Apple Developer Program, which costs **US$99 per year**, for TestFlight and App Store builds and ad-hoc iOS installs.
- **Google Play:** you need a Play Console developer account, which costs **US$25 once**. Before publishing the app, you also need to complete Google's identity verification and closed-testing requirements.
- Set `EXPO_PUBLIC_API_URL` in `eas.json` to your deployed Worker URL. Replace `ascAppId` and the Play service-account path before you run `eas submit`.
- Store listing: a finance app needs a clear "prototype / not FCA-authorised" description. Without a real licence, Apple and Google may reject a finance app that looks like a real product, so use TestFlight and internal testing tracks for investor demos.

## Status and gaps

- **Not FCA-authorised.** No real money, credit or partner. All payment, KYC and lending decisions come from a simulated provider behind ports. The [partner template](apps/api/src/adapters/partner-template) shows where a licensed provider would plug in.
- USD is modelled end to end in the ledger, but only GBP is enabled.
- Web sessions are kept in `sessionStorage` (see SECURITY.md). Native sessions use the Keychain or Keystore through expo-secure-store.
