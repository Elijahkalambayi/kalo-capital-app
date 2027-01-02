# Kalo Capital

> **Prototype — test money only. Kalo Capital is not authorised by the FCA; no real money or credit is offered. Rates and projections in the demo are simulated. They are not guaranteed returns.**

Kalo Capital is an Anytime Pay demo funded by a private community pot. Finish a shift and take some of the pay you already earned, or put in from £1. Nobody sees names or employers. One Expo / React Native app runs on iOS, Android and the web. A Cloudflare Workers API (Hono, D1) keeps a double-entry ledger. The app never asks for or accepts bank or card details. Capital at risk.

**Landing page:** https://kalo-capital.pages.dev

**Live app preview:** https://kalo-capital-app.pages.dev — the static Expo web export, talking to the deployed API at **https://kalo-capital-api.kalocapital.workers.dev** (Workers + D1, sandbox provider, test money only). Sign-up works end to end on the preview (see [Deploying](#deploying)).

## Screenshots

From `apps/mobile/screenshots` (Playwright, phone shots at 390×844). The desktop shot is the same web build on a wide viewport, inside the phone frame. Figures on Invest are simulated projections.

| Home                                                                                                                                                              | Put In                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="./apps/mobile/screenshots/03-dashboard.png" alt="Home with a £100 test wallet, the live Kalo Pot, Put In, Take Out and Financial Portal" width="230" /> | <img src="./apps/mobile/screenshots/04-put-in.png" alt="Put In screen showing the live Kalo Pot, Earned-Wage Core and Balanced mix, and a put-in amount" width="230" /> |

| Take Out                                                                                                                                                                                        | Learn                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="./apps/mobile/screenshots/06b-earned-pay.png" alt="Take Out screen showing unlocked Available to Draw Now after a completed shift, with 25/50/75% Day Week Month caps" width="230" /> | <img src="./apps/mobile/screenshots/07-learn.png" alt="Learn tab explaining the shared pot, blindfolded lending, Anytime Pay and the flat access fee" width="230" /> |

## Highlights / what I built

**One client for iOS, Android and web.** Expo SDK 58, Expo Router, React Native 0.88 and TypeScript. The same code runs in Expo Go, in EAS native builds and as a static export on Cloudflare Pages. At 640px and wider the web build sits in a phone frame. [ADR 0001](docs/adr/0001-expo-react-native-single-codebase.md).

**Server-authoritative double-entry ledger.** The app is a thin client. Balances, the Trust Score, credit limits, schedules and projections are computed on the API and returned as one `StateDTO`. Money is integer minor units. Every movement is a journal entry whose postings sum to zero per currency, committed as one atomic D1 batch with an idempotency key and a compare-and-swap on the user row. The same request replays its stored result. Concurrent spends share one balance and cannot overdraw it. Domain maths lives in `packages/shared`, so a client preview matches the server. [ADR 0002](docs/adr/0002-server-authoritative-state-and-double-entry-ledger.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

**Ports, outbox and a payment state machine.** Domain code depends on ports for payments, accounts, KYC, lending, investments and notifications. A sandbox adapter simulates declines (£13.13), one-off outages (£66.66) and asynchronous settlement. The partner template is the seam for a licensed provider, and it refuses to run until it is implemented. Provider calls are written to a transactional outbox and retried with backoff. An inline response, a signed webhook and a poller all apply the same compare-and-swap transitions. Hourly reconciliation compares the ledger with the provider statement. [ADR 0004](docs/adr/0004-ports-adapters-outbox.md).

**Own auth, rotating sessions.** Passwords are PBKDF2-SHA256 (100,000 iterations). Access tokens are 15-minute HS256 JWTs. Refresh tokens are opaque, stored as hashes, and rotate on every use; presenting a used token revokes the session. Native tokens use the Keychain or Keystore via expo-secure-store. Web uses `sessionStorage`. [ADR 0005](docs/adr/0005-auth-tokens.md) and [SECURITY.md](SECURITY.md).

**Tests.** 96 API tests (Vitest on workerd + D1 through `@cloudflare/vitest-plugin`) and 48 shared tests cover ledger invariants, concurrent spend, idempotency replay and conflicts, auth and refresh rotation, pot put-in, PII-free lender responses, punch-verified earned pay, living-wage 50% and higher-earner 75% caps, optional stricter caps, capped draw fees, invite-code job linking, shift CSV crediting, payday deduction sheets, webhooks with signature checks, the outbox, reconciliation and adapter contracts. 26 Playwright steps drive the web build at 390×844 from sign-up through Put In, Take Out, Connect Your Job, Employer Pilot Portal, Financial Portal, Learn, offline mode and account deletion. Detail under [Tests](#tests).

**CI.** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` and every pull request, on Node 24. The check job runs typecheck, ESLint (`--max-warnings=0`), Prettier and `npm test`. The e2e job then installs Playwright, runs the web build and the 390×844 suite, runs `expo-doctor@1.21.6` with `EXPO_OFFLINE=1` (that release passed 20/20 on 5 Nov 2026; offline mode checks the installed SDK’s module map instead of the live Expo version list), and uploads screenshots.

**Decision records.** Six ADRs in [docs/adr](docs/adr): the single Expo codebase, the ledger, D1’s single writer and how writes would scale (shard by user id, or a Durable Object per user), the outbox, auth tokens, and the blindfolded pot with earned pay. The local load test — about 39 ledger writes/s, 322 authenticated reads/s, 0 errors, ledger still balanced — is under [Load test](#load-test-honest-numbers). [ADR 0003](docs/adr/0003-d1-single-writer-and-scaling.md).

| Part                             | Path              | Stack                                                                                     |
| -------------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| Mobile app (iOS / Android / web) | `apps/mobile`     | Expo SDK 58, Expo Router, React Native 0.88, TypeScript, React Query, expo-secure-store   |
| API                              | `apps/api`        | Cloudflare Workers, Hono, D1 (SQLite), zod                                                |
| Shared domain + contracts        | `packages/shared` | Money in minor units, Trust Score, credit and investing models, zod request schemas, DTOs |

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
4. Start Expo. Then either press **w** for the web app on http://localhost:8081, or scan the QR code with **Expo Go** on a phone on the same Wi-Fi.

On a phone, the app finds the API at `http://<your-computer-ip>:8787` automatically. To override this, set `EXPO_PUBLIC_API_URL` (see [`.env.example`](.env.example)).

### Try it

Sign up with any email and a password of 10 or more characters. You must confirm this is a prototype and agree to the Terms & Conditions. You start with **£100 of test money**.

- **Onboarding:** name, one or more roles (Borrower, Lender, Credit-builder), and risk comfort, then a simulated identity check.
- **Home:** wallet, live Kalo Pot, and the two actions **Put In** and **Take Out**.
- **Put In:** add from £1, choose Earned-Wage Core or Balanced, and see the money spread across anonymised worker draws. About 70% of collected fees is an illustrative lender share over 1 to 2 months. Capital at risk.
- **Take Out:** connect your job with an employer invite code (`KALO-DEMO` or `APEX-LON`). Pay unlocks only after a punched shift. Annual pay at or below the living-wage line is hard-capped at 50%. Above that line the hard cap is 75%, with a 50% recommendation. An optional stricter cap can always be set. The standard fee is 2%, never more than £2. After 3 Anytime Pay takes are paid back on payday the fee is 1.5% (max £1.50). Money currently in the Kalo Pot makes it 1% (max £1). The lower rate wins if both apply. Screens show the person's own pot balance, never the total pot size.
- **Employer Pilot Portal:** from Profile, demo invite codes, staff roster, sample shift sync or CSV upload, and a one-click payday deduction CSV. Simulated data only.
- **Financial Portal:** Day / Week / Month earnings, the verified shift ledger, draw history, and the blindfolded pot summary. Capital at risk.
- **Wallet:** add or withdraw test money, advance the simulated month, and read activity.
- **Learn:** Pay-tailored lessons that follow hourly rate and weekly hours, a Payday Split simulator, 1-tap money scenarios, and an Ask Kalo AI Coach. Educational information only — not regulated financial advice. Anytime Pay caps, the capped fee, the shared pot, punch verification, credit-building habits and the employer perk stay on the same tab.
- **Profile:** edit profile, hide balances, read the Terms & Conditions (version and acceptance status), export data as JSON, verify your own ledger, reset the demo, log out or delete the account.
- **Terms & Conditions:** a plain-English screen, version December 2026, covering the test-money prototype, Anytime Pay, the Kalo Pot, Capital at risk, and how to contact support. The legal operator is Elie Kaniki Kalambayi (preferred name: Elijah Elie Kalambayi).

#### Sandbox magic values

| Input                                     | Result                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Deposit or withdraw **£13.13**            | Declined by the simulated provider. The payment ends as `failed`, and a withdrawal is refunded to the wallet.                                                            |
| Deposit or withdraw **£66.66**            | One-off provider outage. The payment stays `processing`, and the outbox retries it with backoff (about 30–60s) until it settles. It is never lost and never moved twice. |
| Legal name containing **"reject"**        | The identity check fails. You can retry with another name.                                                                                                               |
| Legal name containing **"sanction test"** | The identity check goes to manual review.                                                                                                                                |

Credit tiers are worked out on the server from the Trust Score:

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
| `npm run check`                      | Runs typecheck, ESLint, the Prettier check and all unit/integration tests (the CI check job)                               |
| `npm test`                           | Runs the shared tests plus the API Vitest suite (workerd + D1 through `@cloudflare/vitest-plugin`)                         |
| `npm run test:e2e`                   | Runs the isolated API, a web build and headless Playwright at 390×844, and writes screenshots to `apps/mobile/screenshots` |
| `npm run loadtest`                   | Runs an autocannon load test against an isolated local API and writes results to `docs/loadtest-results.json`              |
| `npm run export:web -w @kalo/mobile` | Static web export to `apps/mobile/dist`, then checks `_redirects` and the banner                                           |
| `npm run doctor -w @kalo/mobile`     | Runs `expo-doctor`                                                                                                         |

## Tests

Counted in the repo. A local run on 4 Nov 2026 passed all of them.

- **Static checks:** `tsc` passes in all workspaces, ESLint reports 0 warnings, Prettier is clean, and `npx expo-doctor` passes 20/20 checks.
- **API + shared:** Vitest covers ledger invariants, concurrent spend, idempotency replay and conflicts, auth and refresh rotation, blindfolded pot top-up, PII-free lender responses, punch-verified earned pay, living-wage 50% and higher-earner 75% caps, optional stricter caps, capped draw fees, pay-tailored Learn maths, the `/api/learn/coach` fallback and compliance guardrails, invite-code job linking, shift CSV crediting, payday deduction sheets, webhooks with signature checks, the outbox, reconciliation and adapter contracts. The API tests include the provider-contract suite, run twice (instant settlement and webhook settlement).
- **E2E (Playwright, 390×844):** The suite covers sign-up validation, Terms & Conditions, sign-up, multi-role onboarding (a rejected ID check, then a pass), the dashboard, a declined deposit, an outage deposit settled by an outbox retry, a withdrawal with validation, a Put In with the £1 minimum and anonymised worker-draw spread, advancing a month, Take Out (Connect Your Job with an invite code, punch out of a shift, both cap tiers, earned-pay draw, capped fee and payday deduction), Financial Portal, Learn (pay-tailored profile, Payday Split simulator, scenario feedback and AI Coach), Connect Your Job, Employer Pilot Portal, Credit-builder, Employer perk, hide balances, the ledger self-check, reset, log out, a failed log-in followed by a successful one, a reload keeping the session, offline mode, account deletion, the desktop phone frame, and the API-unreachable state.

CI runs the same checks on every push to `main` and every pull request. See [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## Load test (honest numbers)

These numbers come from `npm run loadtest` (`docs/loadtest-results.json`, 4 Nov 2026): autocannon, 50 connections, 15s per scenario, 120 users, on a local `wrangler dev` (workerd + SQLite) on an 8-vCPU box.

| Scenario                                                         | Avg req/s | p50      | p99      | Errors |
| ---------------------------------------------------------------- | --------- | -------- | -------- | ------ |
| `GET /health` (no DB)                                            | 712       | 64 ms    | 175 ms   | 0      |
| `GET /v1/me/state` (authenticated, ~12 queries)                  | 322       | 146 ms   | 280 ms   | 0      |
| `POST` £1 deposit/withdraw (idempotency + balanced ledger batch) | 39        | 1,240 ms | 1,531 ms | 0      |

After the run, the ledger self-check balanced across 374 accounts with 0 unbalanced entries.

**Limitation:** writes are limited by SQLite's single writer. Every money movement is one atomic D1 batch that runs one at a time per database. A single production D1 database has the same single-writer primary, so its write rate sits in the same order of magnitude. Reads scale out through D1 read replicas and Workers. The way to scale writes is to shard users across D1 databases (the user id is already on every row) or to move the ledger to a Durable Object per user. See [ADR 0003](docs/adr/0003-d1-single-writer-and-scaling.md). These numbers are for spotting regressions, not for capacity planning.

## Deploying

### Web preview: Cloudflare Pages (`kalo-capital-app`)

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=https://kalo-capital-api.kalocapital.workers.dev npm run export:web
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npx wrangler pages deploy dist --project-name kalo-capital-app --branch main
```

`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are placeholders for your shell. They are not stored in this repo.

`public/_redirects` (`/* /index.html 200`) gives the SPA a fallback. `public/_headers` sets security headers. On screens 640px or wider, the web build shows the app inside a phone frame.

The landing page is a separate Pages project: https://kalo-capital.pages.dev.

### API: Workers + D1 (deployed)

The API is live at **https://kalo-capital-api.kalocapital.workers.dev** (first deployed 4 Nov 2026). Apply any new D1 migrations, including `0008_terms_acceptance.sql`, `0009_employer_pilot.sql` and `0010_partner_marketplace.sql`, before relying on Connect Your Job in a deployed environment:

| Item                | Value                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker script       | `kalo-capital-api` (workers.dev route on, previews off, cron `* * * * *` for the outbox, polling and reconciliation)                         |
| workers.dev account | `kalocapital.workers.dev`                                                                                                                    |
| D1 database         | `kalo-capital-db` (`7d3fdc61-93b7-4a46-af30-9fb68c3fe4f3`), migrations `0001` and `0002` applied and recorded in `d1_migrations`             |
| Vars                | As in `wrangler.jsonc`: `MONEY_PROVIDER=sandbox`, `SANDBOX_SETTLEMENT=instant`, `CORS_ORIGINS` includes `https://kalo-capital-app.pages.dev` |
| CORS                | The listed origins plus any `https://<hash>.kalo-capital-app.pages.dev` preview (regex in `src/http/app.ts`)                                 |
| Secrets             | `JWT_SECRET`, `SANDBOX_WEBHOOK_SECRET`, `IP_HASH_SALT`, `ADMIN_TOKEN`: random 32-byte hex, set as secret bindings, never committed           |

The first deploy built the bundle locally with `npx wrangler deploy --dry-run --outdir dist --minify` (no auth) and uploaded it with the Cloudflare API: multipart `PUT /accounts/{id}/workers/scripts/kalo-capital-api` with the module, compatibility settings, and the D1, rate-limit, var and secret bindings, then `POST .../subdomain` and `PUT .../schedules`. Migrations were applied in order through the D1 `query` endpoint. That path was used because the wrangler token available at the time only had Pages permissions.

To redeploy with wrangler, use a token with the permissions below. `wrangler.jsonc` already holds the real `database_id`:

```bash
cd apps/api
npx wrangler d1 migrations apply DB --remote   # only new migrations; 0001-0002 are recorded as applied
npx wrangler deploy                            # keeps existing secrets
# rotate a secret: npx wrangler secret put JWT_SECRET   (rotating JWT_SECRET logs everyone out)
```

Check it: `curl https://kalo-capital-api.kalocapital.workers.dev/health`. `npm run test:e2e:live -w @kalo/mobile` signs up a throwaway user on the live preview, checks the £100 test wallet and deletes the account.

The API token needs **Account → Workers Scripts → Edit**, **Account → D1 → Edit** and **Account → Cloudflare Pages → Edit**.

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

- **Apple:** the Apple Developer Program (**US$99 per year**) is required for TestFlight, App Store builds and ad-hoc iOS installs.
- **Google Play:** a Play Console developer account (**US$25 once**) is required. Before publishing, complete Google's identity verification and closed-testing requirements.
- Set `EXPO_PUBLIC_API_URL` in `eas.json` to the deployed Worker URL. Replace `ascAppId` and the Play service-account path before `eas submit`.
- Store listing: say clearly that this is a prototype and that Kalo Capital is not FCA-authorised. Apple and Google may reject a finance app that looks like a live product, so use TestFlight and internal testing tracks for demos.

## Status and gaps

- **Not FCA-authorised.** No real money, credit or partner. Payment, KYC and lending decisions come from a simulated provider behind ports. The [partner template](apps/api/src/adapters/partner-template) is where a licensed provider would plug in.
- USD is modelled end to end in the ledger. Only GBP is enabled.
- Web sessions are kept in `sessionStorage` (see [SECURITY.md](SECURITY.md)). Native sessions use the Keychain or Keystore through expo-secure-store.

## Languages

The app ships in 36 languages: English, French, Simplified Chinese, Traditional Chinese, Spanish, Portuguese (Brazil), German, Italian, Dutch, Polish, Romanian, Turkish, Russian, Ukrainian, Hindi, Bengali, Punjabi, Tamil, Gujarati, Swahili, Lingala, Tshiluba, Yoruba, Igbo, Hausa, Amharic, Somali, Zulu, Afrikaans, Twi, Tagalog, Vietnamese, Indonesian, Japanese, Korean and Thai.

People can switch with the globe button (globe + current language code). It sits on the welcome screen and in the prototype banner on every other screen, including log in and sign up. Profile → Settings also lists Language first.

The language sheet has a search box at the top. Typing a language name in English or in its own script (for example “Lingala”, “Lingála” or “français”), or a country (for example “Congo”, “DRC”, “Nigeria”, “Brazil” or “China”), filters the list. Country names are mapped in `COUNTRY_LANGUAGES` in `apps/mobile/src/i18n/languages.ts` (DR Congo, Congo and DRC include Lingala, Tshiluba, French and Swahili; Kasai includes Tshiluba and French; Nigeria includes English, Yoruba, Igbo and Hausa). Each row shows the language in its own script, with the English name underneath. Recently used languages and the device language are shown at the top when the search box is empty.

The choice is saved on the device (`kalo.language.v1`), and recently used languages are saved in `kalo.language.recent.v1`. If nothing is saved, the app uses the device or browser language when that language is shipped, otherwise English. Traditional Chinese (`zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant`) uses Traditional Chinese. Switching is instant and does not need a restart.

English is bundled with the app. Every other locale file is loaded only when that language is used.

Arabic and Urdu were prepared but are not shipped: at a 390×844 phone size, setting the page to right-to-left shifted the welcome layout and clipped the controls. The app stays left-to-right until that layout is fixed.

Inter does not include Indic, Ethiopic, Thai, Japanese, Korean or Chinese glyphs. The web export adds small Noto Sans subsets under `/fonts`, limited to the characters the translations use. `unicode-range` means a browser downloads a subset only when that script is shown.

Translation keys are the English text. Files live in `apps/mobile/src/i18n/locales/`.

To add a language:

1. Copy `apps/mobile/src/i18n/locales/en.json` to a new file, for example `es.json`.
2. Translate the values. Keep every `{{1}}`, `{{2}}` placeholder.
3. Add the language to `LANGUAGES` in `apps/mobile/src/i18n/languages.ts`, with its native name, English name, the short code shown next to the globe, an Intl locale, and whether it is right-to-left.
4. Add a loader in `apps/mobile/src/i18n/loaders.ts`.
5. Map the device language in `matchLanguage`, and add country names to `COUNTRY_LANGUAGES` if useful.
6. Run `npm test` so the locale key check stays green.

These translations were produced by machine translation and still need review by a native speaker before they are treated as final copy: French, Simplified Chinese, Traditional Chinese, Spanish, Portuguese (Brazil), German, Italian, Dutch, Polish, Romanian, Turkish, Russian, Ukrainian, Hindi, Bengali, Punjabi, Tamil, Gujarati, Swahili, Lingala, Tshiluba, Yoruba, Igbo, Hausa, Amharic, Somali, Zulu, Afrikaans, Twi, Tagalog, Vietnamese, Indonesian, Japanese, Korean and Thai.
