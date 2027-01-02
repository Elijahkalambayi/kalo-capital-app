-- Family Pot (prototype, test money only).
-- An earner creates a family pot and invites adult family members. When the earner
-- finishes a shift, their chosen share (1-50%) of that shift's base pay is moved
-- from the Kalo Pot into the family pot, like an earned-pay draw, and comes off
-- their payday. Members spend from the family pot on their (simulated) Kalo card,
-- within a weekly limit set by an earner, unless an earner has frozen them.

ALTER TABLE work_links ADD COLUMN family_shared INTEGER NOT NULL DEFAULT 0 CHECK (family_shared >= 0);

INSERT INTO ledger_accounts (id, owner_user_id, kind, currency, allow_negative, balance, created_at) VALUES
  ('system:family_spend:GBP', NULL, 'system_family_spend', 'GBP', 1, 0, 0),
  ('system:family_spend:USD', NULL, 'system_family_spend', 'USD', 1, 0, 0);

CREATE TABLE family_pots (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  currency    TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  created_by  TEXT NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  -- Compare-and-swap token: every family change bumps it, so two changes to the
  -- same pot (e.g. two members spending at once) can never both commit on stale data.
  version     INTEGER NOT NULL DEFAULT 0 CONSTRAINT ck_family_pot_version CHECK (version >= 0),
  created_at  INTEGER NOT NULL
);

-- One ledger account per pot: family:<pot id>:<currency>. Never negative.
CREATE TABLE family_members (
  id            TEXT PRIMARY KEY,
  pot_id        TEXT NOT NULL REFERENCES family_pots(id),
  user_id       TEXT NOT NULL REFERENCES users(id),
  role          TEXT NOT NULL CHECK (role IN ('earner', 'member')),
  display_name  TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'removed')),
  -- Earners: % of each finished shift's base pay that goes to the family pot (1-50%).
  share_percent INTEGER NOT NULL DEFAULT 1 CHECK (share_percent BETWEEN 1 AND 50),
  share_paused  INTEGER NOT NULL DEFAULT 0 CHECK (share_paused IN (0, 1)),
  -- Weekly spending limit in pence, set by an earner.
  weekly_limit  INTEGER NOT NULL DEFAULT 0 CHECK (weekly_limit >= 0),
  joined_at     INTEGER NOT NULL
);
CREATE INDEX idx_family_members_user ON family_members(user_id, status);
CREATE INDEX idx_family_members_pot ON family_members(pot_id, status);

CREATE TABLE family_invites (
  id           TEXT PRIMARY KEY,
  pot_id       TEXT NOT NULL REFERENCES family_pots(id),
  contact      TEXT NOT NULL,
  contact_kind TEXT NOT NULL CHECK (contact_kind IN ('email', 'phone')),
  role         TEXT NOT NULL CHECK (role IN ('earner', 'member')),
  code         TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'cancelled')),
  invited_by   TEXT NOT NULL REFERENCES users(id),
  accepted_by  TEXT REFERENCES users(id),
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_family_invites_pot ON family_invites(pot_id, status);

-- Family activity feed. amount is pence where relevant.
CREATE TABLE family_events (
  id             TEXT PRIMARY KEY,
  pot_id         TEXT NOT NULL REFERENCES family_pots(id),
  kind           TEXT NOT NULL CHECK (kind IN ('created', 'invited', 'joined', 'share', 'contribution', 'limit', 'spend', 'freeze', 'unfreeze', 'removed', 'left', 'payday')),
  actor_user_id  TEXT REFERENCES users(id),
  member_id      TEXT REFERENCES family_members(id),
  amount         INTEGER,
  share_percent  INTEGER,
  shift_pay      INTEGER,
  sim_month      INTEGER,
  day_index      INTEGER,
  settled        INTEGER NOT NULL DEFAULT 0 CHECK (settled IN (0, 1)),
  detail         TEXT,
  entry_id       TEXT,
  created_at     INTEGER NOT NULL,
  seq            INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_family_events_pot ON family_events(pot_id, created_at DESC);
CREATE INDEX idx_family_events_actor ON family_events(actor_user_id, kind, settled);

-- Card spends by family members (test money).
CREATE TABLE family_spends (
  id          TEXT PRIMARY KEY,
  pot_id      TEXT NOT NULL REFERENCES family_pots(id),
  member_id   TEXT NOT NULL REFERENCES family_members(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  merchant    TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_family_spends_member ON family_spends(member_id, created_at DESC);

-- In-app "ready to use" notices for members.
CREATE TABLE family_notices (
  id          TEXT PRIMARY KEY,
  pot_id      TEXT NOT NULL REFERENCES family_pots(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  amount      INTEGER NOT NULL CHECK (amount >= 0),
  message     TEXT NOT NULL,
  seen        INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0, 1)),
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_family_notices_user ON family_notices(user_id, seen, created_at DESC);
