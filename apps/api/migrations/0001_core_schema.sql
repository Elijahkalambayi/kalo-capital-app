-- Kalo Capital core schema.
-- Conventions:
--   * Money is INTEGER minor units (pence/cents). Never REAL.
--   * Timestamps are INTEGER milliseconds since the Unix epoch (UTC).
--   * Named CHECK constraints are part of the API: the Worker maps their
--     names to domain errors (see src/infra/db.ts).

-- ---------------------------------------------------------------- users ----
CREATE TABLE users (
  id               TEXT PRIMARY KEY,
  email            TEXT NOT NULL UNIQUE,
  password_hash    TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
  name             TEXT NOT NULL DEFAULT '',
  goal             TEXT CHECK (goal IN ('invest', 'credit', 'save', 'learn')),
  risk             TEXT CHECK (risk IN ('cautious', 'balanced', 'adventurous')),
  identity_status  TEXT NOT NULL DEFAULT 'none' CHECK (identity_status IN ('none', 'passed', 'review', 'rejected')),
  onboarded        INTEGER NOT NULL DEFAULT 0 CHECK (onboarded IN (0, 1)),
  welcome_granted  INTEGER NOT NULL DEFAULT 0 CHECK (welcome_granted IN (0, 1)),
  sim_month        INTEGER NOT NULL DEFAULT 0 CHECK (sim_month >= 0),
  sim_epoch        INTEGER NOT NULL,
  autopay          INTEGER NOT NULL DEFAULT 0 CHECK (autopay IN (0, 1)),
  hide_balances    INTEGER NOT NULL DEFAULT 0 CHECK (hide_balances IN (0, 1)),
  currency         TEXT NOT NULL DEFAULT 'GBP' CHECK (currency IN ('GBP', 'USD')),
  -- Optimistic concurrency token. Mutations compare-and-swap it inside their
  -- batch; a stale version is set to -1, which this CHECK rejects, aborting
  -- the whole batch atomically.
  version          INTEGER NOT NULL DEFAULT 0 CONSTRAINT ck_user_version CHECK (version >= 0),
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

-- ------------------------------------------------------- auth sessions ----
-- A session is a refresh-token family. Rotation issues a new token in the same
-- family; presenting an already-used token revokes the whole family.
CREATE TABLE sessions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id),
  created_at     INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL,
  revoked_at     INTEGER,
  revoke_reason  TEXT,
  user_agent     TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE refresh_tokens (
  token_hash   TEXT PRIMARY KEY, -- SHA-256 of the opaque token; the token itself is never stored
  session_id   TEXT NOT NULL REFERENCES sessions(id),
  user_id      TEXT NOT NULL REFERENCES users(id),
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  used_at      INTEGER
);
CREATE INDEX idx_refresh_session ON refresh_tokens(session_id);

-- ---------------------------------------------------------------- ledger ---
-- Double-entry ledger. Each journal entry has >= 2 postings whose amounts sum
-- to zero (enforced by the writer and verified by reconciliation). An account
-- balance is the sum of its postings and is maintained by a trigger, so the
-- cached balance can never drift from the postings within a transaction.
CREATE TABLE ledger_accounts (
  id              TEXT PRIMARY KEY, -- e.g. user:<id>:wallet:GBP, system:interest_income:GBP
  owner_user_id   TEXT REFERENCES users(id),
  kind            TEXT NOT NULL,
  currency        TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  allow_negative  INTEGER NOT NULL DEFAULT 0 CHECK (allow_negative IN (0, 1)),
  balance         INTEGER NOT NULL DEFAULT 0,
  external_ref    TEXT,
  created_at      INTEGER NOT NULL,
  CONSTRAINT ck_ledger_non_negative CHECK (allow_negative = 1 OR balance >= 0)
);
CREATE INDEX idx_ledger_accounts_owner ON ledger_accounts(owner_user_id);

CREATE TABLE journal_entries (
  id               TEXT PRIMARY KEY,
  user_id          TEXT REFERENCES users(id),
  kind             TEXT NOT NULL,
  description      TEXT NOT NULL,
  currency         TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  sim_month        INTEGER,
  payment_id       TEXT,
  provider         TEXT,
  external_ref     TEXT,
  idempotency_key  TEXT,
  created_at       INTEGER NOT NULL
);
CREATE INDEX idx_journal_user ON journal_entries(user_id, created_at);
CREATE INDEX idx_journal_payment ON journal_entries(payment_id);

CREATE TABLE postings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id    TEXT NOT NULL REFERENCES journal_entries(id),
  account_id  TEXT NOT NULL REFERENCES ledger_accounts(id),
  amount      INTEGER NOT NULL CHECK (amount <> 0), -- signed: + increases the account, - decreases it
  currency    TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_postings_entry ON postings(entry_id);
CREATE INDEX idx_postings_account ON postings(account_id);

-- Database-enforced double entry: after writing an entry's postings the writer
-- inserts one row here computed FROM the postings. If they do not sum to zero
-- (or there are fewer than two) the CHECK fails and the whole batch rolls back.
CREATE TABLE journal_entry_totals (
  entry_id       TEXT PRIMARY KEY REFERENCES journal_entries(id),
  total          INTEGER NOT NULL CONSTRAINT ck_entry_balanced CHECK (total = 0),
  posting_count  INTEGER NOT NULL CONSTRAINT ck_entry_min_postings CHECK (posting_count >= 2)
);

-- A posting must be in its account's currency.
CREATE TRIGGER trg_postings_currency BEFORE INSERT ON postings
WHEN NEW.currency <> (SELECT currency FROM ledger_accounts WHERE id = NEW.account_id)
BEGIN
  SELECT RAISE(ABORT, 'ledger_currency_mismatch');
END;

-- Balances are derived from postings, atomically, in the same statement.
-- ck_ledger_non_negative then rejects any posting that would overdraw.
CREATE TRIGGER trg_postings_apply_balance AFTER INSERT ON postings
BEGIN
  UPDATE ledger_accounts SET balance = balance + NEW.amount WHERE id = NEW.account_id;
END;

-- The journal is append-only: corrections are new, reversing entries.
CREATE TRIGGER trg_postings_no_update BEFORE UPDATE ON postings
BEGIN
  SELECT RAISE(ABORT, 'ledger_append_only');
END;
CREATE TRIGGER trg_postings_no_delete BEFORE DELETE ON postings
BEGIN
  SELECT RAISE(ABORT, 'ledger_append_only');
END;
CREATE TRIGGER trg_journal_no_update BEFORE UPDATE ON journal_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_append_only');
END;
CREATE TRIGGER trg_journal_no_delete BEFORE DELETE ON journal_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_append_only');
END;
-- Application code never writes ledger_accounts.balance directly; only the
-- trigger above does. Reconciliation re-derives every balance from postings
-- and flags any difference (see src/domain/reconciliation).

-- ------------------------------------------------------------- payments ----
-- External money movements. Lifecycle (src/domain/payments/stateMachine.ts):
--   pending -> processing -> settled -> reversed
--          \-> failed     \-> failed
CREATE TABLE payments (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id),
  direction        TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  amount           INTEGER NOT NULL CHECK (amount > 0),
  currency         TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  status           TEXT NOT NULL CONSTRAINT ck_payment_transition CHECK (status IN ('pending', 'processing', 'settled', 'failed', 'reversed')),
  provider         TEXT NOT NULL,
  external_ref     TEXT,
  idempotency_key  TEXT NOT NULL,
  failure_reason   TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  settled_at       INTEGER,
  UNIQUE (user_id, idempotency_key)
);
CREATE UNIQUE INDEX idx_payments_external ON payments(provider, external_ref) WHERE external_ref IS NOT NULL;
CREATE INDEX idx_payments_user ON payments(user_id, created_at);
CREATE INDEX idx_payments_status ON payments(status);

CREATE TABLE payment_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id   TEXT NOT NULL REFERENCES payments(id),
  from_status  TEXT,
  to_status    TEXT NOT NULL,
  source       TEXT NOT NULL, -- api | provider_response | webhook | reconciliation | admin
  detail       TEXT,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_payment_events_payment ON payment_events(payment_id);

-- ------------------------------------------------------------- investing ---
CREATE TABLE opportunities (
  id           TEXT PRIMARY KEY,
  template_id  TEXT NOT NULL,
  round        INTEGER NOT NULL DEFAULT 1,
  title        TEXT NOT NULL,
  borrower     TEXT NOT NULL,
  category     TEXT NOT NULL,
  location     TEXT NOT NULL,
  summary      TEXT NOT NULL,
  purpose      TEXT NOT NULL,
  currency     TEXT NOT NULL DEFAULT 'GBP' CHECK (currency IN ('GBP', 'USD')),
  target       INTEGER NOT NULL CHECK (target > 0),
  raised       INTEGER NOT NULL DEFAULT 0,
  rate_bps     INTEGER NOT NULL CHECK (rate_bps > 0),
  term         INTEGER NOT NULL CHECK (term > 0),
  band         TEXT NOT NULL CHECK (band IN ('A', 'B', 'C')),
  emoji        TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'funded')),
  created_at   INTEGER NOT NULL,
  -- Global over-funding is impossible even under concurrent investment.
  CONSTRAINT ck_opportunity_not_overfunded CHECK (raised >= 0 AND raised <= target)
);
CREATE INDEX idx_opportunities_status ON opportunities(status);
CREATE UNIQUE INDEX idx_opportunities_round ON opportunities(template_id, round);

CREATE TABLE investments (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL REFERENCES users(id),
  opportunity_id      TEXT NOT NULL REFERENCES opportunities(id),
  currency            TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  principal           INTEGER NOT NULL CHECK (principal > 0),
  rate_bps            INTEGER NOT NULL,
  term                INTEGER NOT NULL,
  band                TEXT NOT NULL,
  start_month         INTEGER NOT NULL,
  months_paid         INTEGER NOT NULL DEFAULT 0,
  principal_returned  INTEGER NOT NULL DEFAULT 0,
  interest_earned     INTEGER NOT NULL DEFAULT 0,
  late_months         INTEGER NOT NULL DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'closed')),
  provider_ref        TEXT,
  created_at          INTEGER NOT NULL
);
CREATE INDEX idx_investments_user ON investments(user_id, status);

-- ---------------------------------------------------------------- credit ---
CREATE TABLE credit_lines (
  user_id         TEXT PRIMARY KEY REFERENCES users(id),
  status          TEXT NOT NULL CHECK (status IN ('approved', 'declined')),
  currency        TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  limit_amount    INTEGER NOT NULL CHECK (limit_amount >= 0),
  apr_bps         INTEGER NOT NULL,
  decided_month   INTEGER NOT NULL,
  decided_score   INTEGER NOT NULL,
  reasons         TEXT NOT NULL, -- JSON array of strings shown to the person
  provider_ref    TEXT,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE drawdowns (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id),
  currency         TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  principal        INTEGER NOT NULL CHECK (principal > 0),
  apr_bps          INTEGER NOT NULL,
  term             INTEGER NOT NULL CHECK (term IN (3, 6)),
  start_month      INTEGER NOT NULL,
  total_repayable  INTEGER NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'repaid', 'closed')),
  provider_ref     TEXT,
  created_at       INTEGER NOT NULL
);
CREATE INDEX idx_drawdowns_user ON drawdowns(user_id, status);
-- At most one active drawdown per person, enforced by the database.
CREATE UNIQUE INDEX idx_one_active_drawdown ON drawdowns(user_id) WHERE status = 'active';

CREATE TABLE instalments (
  drawdown_id  TEXT NOT NULL REFERENCES drawdowns(id),
  n            INTEGER NOT NULL,
  due_month    INTEGER NOT NULL,
  amount       INTEGER NOT NULL CHECK (amount > 0),
  paid         INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'paid', 'paid_late', 'missed')),
  paid_month   INTEGER,
  PRIMARY KEY (drawdown_id, n),
  CONSTRAINT ck_instalment_paid CHECK (paid >= 0 AND paid <= amount)
);

-- ------------------------------------------------------ behaviour / score ---
CREATE TABLE saving_months (
  user_id  TEXT NOT NULL REFERENCES users(id),
  month    INTEGER NOT NULL,
  PRIMARY KEY (user_id, month)
);

CREATE TABLE score_history (
  user_id  TEXT NOT NULL REFERENCES users(id),
  month    INTEGER NOT NULL,
  score    INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  PRIMARY KEY (user_id, month)
);

CREATE TABLE activity (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  sim_month   INTEGER NOT NULL,
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  detail      TEXT,
  amount      INTEGER,
  currency    TEXT NOT NULL DEFAULT 'GBP',
  entry_id    TEXT,
  created_at  INTEGER NOT NULL,
  seq         INTEGER NOT NULL DEFAULT 0 -- orders rows written in the same millisecond
);
CREATE INDEX idx_activity_user ON activity(user_id, created_at DESC, seq DESC);

-- ------------------------------------------------------------ reliability ---
-- Request idempotency: the key row is written in the same atomic batch as the
-- effect, so "effect happened" and "key recorded" can never disagree.
CREATE TABLE idempotency_keys (
  user_id        TEXT NOT NULL,
  key            TEXT NOT NULL,
  method         TEXT NOT NULL,
  path           TEXT NOT NULL,
  request_hash   TEXT NOT NULL,
  status_code    INTEGER NOT NULL,
  response_body  TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX idx_idempotency_created ON idempotency_keys(created_at);

-- Transactional outbox: provider calls are recorded with the business change
-- and delivered at-least-once by the dispatcher with exponential backoff.
-- Each message carries a stable idempotency key that is sent to the provider.
CREATE TABLE outbox (
  id               TEXT PRIMARY KEY,
  topic            TEXT NOT NULL,
  payload          TEXT NOT NULL,
  idempotency_key  TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'dead')),
  attempts         INTEGER NOT NULL DEFAULT 0,
  next_attempt_at  INTEGER NOT NULL,
  locked_until     INTEGER,
  last_error       TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX idx_outbox_due ON outbox(status, next_attempt_at);

-- Inbound webhooks are de-duplicated by (provider, event_id) before processing.
CREATE TABLE webhook_events (
  provider      TEXT NOT NULL,
  event_id      TEXT NOT NULL,
  type          TEXT NOT NULL,
  payload       TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('received', 'processed', 'ignored', 'failed')),
  detail        TEXT,
  received_at   INTEGER NOT NULL,
  processed_at  INTEGER,
  PRIMARY KEY (provider, event_id)
);

-- --------------------------------------------------------- provider state ---
CREATE TABLE kyc_checks (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  provider      TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('identity', 'aml_screening')),
  status        TEXT NOT NULL CHECK (status IN ('passed', 'review', 'rejected', 'clear', 'hit')),
  external_ref  TEXT,
  detail        TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_kyc_user ON kyc_checks(user_id);

CREATE TABLE provider_accounts (
  user_id              TEXT NOT NULL REFERENCES users(id),
  provider             TEXT NOT NULL,
  currency             TEXT NOT NULL,
  external_account_id  TEXT NOT NULL,
  status               TEXT NOT NULL,
  created_at           INTEGER NOT NULL,
  PRIMARY KEY (user_id, provider, currency)
);

CREATE TABLE notifications (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id),
  channel          TEXT NOT NULL,
  template         TEXT NOT NULL,
  title            TEXT NOT NULL,
  body             TEXT NOT NULL,
  idempotency_key  TEXT NOT NULL UNIQUE,
  created_at       INTEGER NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at);

-- The sandbox provider's own "bank-side" book. It plays the role of the
-- partner's systems so reconciliation has an independent statement to compare.
CREATE TABLE sandbox_provider_transactions (
  id               TEXT PRIMARY KEY, -- the external reference returned to us
  idempotency_key  TEXT NOT NULL UNIQUE,
  kind             TEXT NOT NULL, -- collection | payout | investment | drawdown | repayment
  amount           INTEGER NOT NULL,
  currency         TEXT NOT NULL,
  status           TEXT NOT NULL,
  client_reference TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

-- ------------------------------------------------------ audit & reconcile ---
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL,
  actor_type  TEXT NOT NULL CHECK (actor_type IN ('user', 'system', 'admin', 'provider', 'anonymous')),
  actor_id    TEXT,
  action      TEXT NOT NULL,
  target      TEXT,
  request_id  TEXT,
  ip_hash     TEXT, -- salted hash, never the raw IP
  detail      TEXT
);
CREATE INDEX idx_audit_actor ON audit_log(actor_id, at);
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_append_only');
END;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_append_only');
END;

CREATE TABLE reconciliation_runs (
  id           TEXT PRIMARY KEY,
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER,
  trigger      TEXT NOT NULL, -- cron | admin | test
  provider     TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('running', 'ok', 'discrepancies', 'error')),
  summary      TEXT
);

CREATE TABLE reconciliation_items (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id    TEXT NOT NULL REFERENCES reconciliation_runs(id),
  kind      TEXT NOT NULL,
  ref       TEXT NOT NULL,
  expected  TEXT,
  actual    TEXT,
  detail    TEXT
);
CREATE INDEX idx_recon_items_run ON reconciliation_items(run_id);
