# Security

This is a **prototype that handles test money only**. The design still follows the controls a regulated product would need, so it can move to real partners without a rewrite. Please report vulnerabilities privately to the maintainers, not in public issues.

## What is never collected

- **No real bank details, card numbers or ID documents.** The app has no fields for them. Deposits and withdrawals move simulated money, and the identity check takes only a legal name and a consent tick.
- No partner credentials appear in the client. Only `EXPO_PUBLIC_API_URL` is embedded in the bundle.

## Authentication and sessions

| Control           | Implementation                                                                                                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Password storage  | PBKDF2-HMAC-SHA256, 100,000 iterations by default, with a random salt per user and a constant-time compare. Weak passwords are rejected: fewer than 10 characters, fewer than 4 distinct characters, or on the common-password list.                                                                                     |
| Access token      | HS256 JWT signed with `JWT_SECRET` (≥32 chars). It expires after 15 minutes and is checked for `iss`, `aud`, `exp` and `nbf`. The session id is checked against the `sessions` table, so a revoked session stops working straight away.                                                                                  |
| Refresh token     | Opaque random 256-bit token, stored only as a SHA-256 hash and valid for 30 days. **It rotates on every use.** Presenting an already-used token revokes the whole session as suspected theft.                                                                                                                            |
| Login enumeration | Unknown emails and wrong passwords get the same generic error, and both run the hash, so the timing matches.                                                                                                                                                                                                             |
| Storage on device | iOS and Android use **expo-secure-store** (Keychain / Keystore) with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, so tokens are not included in backups. Android `allowBackup` is `false`.                                                                                                                                     |
| Storage on web    | `sessionStorage`, scoped to the tab and cleared when it closes. Web has no secure hardware store, so this is an accepted prototype trade-off. **For production web, move the refresh token to an `HttpOnly; Secure; SameSite=Strict` cookie** on an API subdomain, and keep only the short-lived access token in memory. |
| Log out / delete  | Revokes the session server-side and wipes local storage. Account deletion requires the password plus typing `DELETE`.                                                                                                                                                                                                    |

## API hardening

- **Input:** every body is parsed with **strict zod schemas**, so unknown keys are rejected. Hono's body limit caps request size. Money values are integers in minor units within explicit limits.
- **Idempotency:** required on money endpoints. Keys are scoped per user and bound to a hash of the request body, so a mismatch returns 409 and a duplicate replays the stored response.
- **Concurrency:** writes use optimistic version checks on the user row inside a single atomic D1 batch, so a double spend is not possible. Payment transitions are compare-and-swap.
- **Rate limits:** Workers Rate Limiting allows 20 requests per minute per IP on auth and 300 per minute per user or IP on the API. Responses carry `Retry-After`.
- **CORS:** an allow-list (`CORS_ORIGINS`) plus `*.kalo-capital-app.pages.dev` previews. Wildcard origins are never sent with credentials.
- **Headers:** `secureHeaders` provides HSTS, `nosniff`, frame denial and a referrer policy. The web app adds `_headers` with `X-Frame-Options: DENY` and a strict `Permissions-Policy`.
- **Webhooks:** HMAC-SHA256 over the raw body with a ±300s timestamp tolerance and a constant-time compare, deduped by event id.
- **Admin endpoints:** `/admin/*` stays off unless `ADMIN_TOKEN` (≥32 chars) is set, and requires it as a bearer token. In production, put them behind Cloudflare Access as well.
- **Errors:** clients get a stable `{error: {code, message, fields?, requestId}}` shape, and stack traces are never returned. Internal errors are logged with the request id.
- **Audit:** an append-only `audit_log` records sign-up, log-in, refresh reuse, money movements, credit decisions, resets and deletions. IP addresses are stored as salted hashes (`IP_HASH_SALT`).

## Secrets handling

- Locally, secrets live in `apps/api/.dev.vars`, which `dev-setup.mjs` creates with random values and git ignores. Production uses `wrangler secret put`.
- Deploy tokens are read from a file into an environment variable at runtime and are never echoed. CI uses repository secrets.
- `.gitignore` excludes `.env*`, `.dev.vars*`, signing keys (`*.jks`, `*.p8`, `*.p12`, `*.key`) and provisioning profiles.

## Known gaps (prototype)

- Web refresh tokens sit in `sessionStorage` (see above).
- There is no device binding, biometric re-authentication or step-up authentication for money movements yet. Production would add these, using expo-local-authentication and server-side risk scoring.
- There is no email verification or password reset flow, because the accounts are demo accounts.
- The in-memory rate-limit fallback only applies within one isolate locally. Production uses the native binding.
