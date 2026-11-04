# 0003 — D1 for persistence and the single-writer limit

- **Status:** Accepted for the prototype, Nov 2026; revisit before production volumes
- **Context:**
  - Workers + D1 gives global edge reads, SQL transactions through `batch()` and zero-ops hosting.
  - Each D1 database has a single writer. The local load test measured about 39 ledger writes per second (p50 1.24s at 50 concurrent connections) with no errors and a balanced ledger, compared with about 322 authenticated reads per second.
- **Decision:** Use one D1 database for the prototype, with optimistic per-user versioning and idempotency so contention returns a retryable `conflict` and never corrupts data. Keep `user_id` on every row so the data can be sharded.
- **Consequences / path to scale:**
  1. Turn on D1 read replication with the Sessions API for read-heavy endpoints.
  2. Shard users across N D1 databases by a hash of the user id, with a small directory database for email lookup.
  3. Alternatively, give each user a Durable Object (with SQLite storage) for their ledger, which serialises writes per user instead of per database, and export to a warehouse for global reconciliation.
  4. Run the load test against a deployed Worker before choosing.
