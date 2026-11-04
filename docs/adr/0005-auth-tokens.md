# 0005 — Own auth with short-lived JWTs and rotating refresh tokens

- **Status:** Accepted for the prototype, Nov 2026
- **Context:** The demo needs sign-up and log-in without a third-party identity provider. The approach must also be credible to security reviewers.
- **Decision:**
  - Passwords are hashed with PBKDF2-SHA256, which is available in Workers WebCrypto.
  - Access tokens are 15-minute HS256 JWTs, checked against a revocable session.
  - Refresh tokens are opaque, stored as hashes, and rotate on every use. Reusing one revokes the whole session.
  - The app refreshes the token single-flight and proactively. Native stores tokens in the Keychain or Keystore; web uses sessionStorage.
- **Consequences:** No vendor lock-in, and the system is easy to test. Production should add email verification, password reset, MFA or passkeys, and HttpOnly cookies on web. A managed identity provider remains an option.
