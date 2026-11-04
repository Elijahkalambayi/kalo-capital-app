# Contributing

## Setup

```bash
npm install
npm run dev        # API :8787 + cron ticker + Expo (press w for web, or scan with Expo Go)
```

## Before you push

```bash
npm run check      # typecheck · eslint (0 warnings) · prettier --check · unit/integration tests
npm run test:e2e   # headless Playwright at 390×844 against an isolated API (optional locally, runs in CI)
```

CI (`.github/workflows/ci.yml`) runs the same commands on every PR.

## Conventions

- **TypeScript strict** everywhere. Never use `any`. Put shared types and zod schemas in `packages/shared`.
- **Money is integers in minor units** (`MinorUnits`). Format only at the edge with `formatMoney`, and never use floats for amounts.
- **The server is the source of truth.** The app shows `StateDTO` and never computes balances, scores, limits or schedules except for previews. Previews use the same `@kalo/shared` functions as the server.
- **Every ledger change is a balanced journal entry**, written in the same D1 batch as the business row it belongs to. Add a test to `apps/api/test/ledger.test.ts` for any new entry kind.
- **Side effects go through ports.** Domain services never call `fetch`. They enqueue an outbox message or call a port.
- **New mutation endpoint:** add a strict zod body, choose whether `Idempotency-Key` is required, run it through `runUserMutation`, return `{result, message, state}`, add an audit action, and add tests for the happy path, validation, replay and conflict cases.
- **Mobile:** use the components in `src/components/ui.tsx`. Tap targets must be at least 48. Every interactive element needs a `testID` and an accessibility label. Handle loading, error and offline states with `WithState` / `ErrorState`. Never remove the prototype banner.
- **Commits:** keep them small, focused and in the imperative mood, prefixed with the area, for example `apps/mobile: add credit settle confirmation`.
- **Architecture decisions:** add an ADR in `docs/adr/NNNN-title.md` using the existing format.

## Never

- Commit secrets, tokens or `.dev.vars`.
- Add fields that collect real bank, card or identity-document data.
- Name a real financial partner in product copy before a contract exists.
