-- Earned pay unlocks only from completed, verified shifts.
-- Workers choose a 25/50/75% withdrawal cap and a Day, Week or Month window.

ALTER TABLE work_links ADD COLUMN cap_bps INTEGER NOT NULL DEFAULT 5000 CHECK (cap_bps IN (2500, 5000, 7500));
ALTER TABLE work_links ADD COLUMN earnings_window TEXT NOT NULL DEFAULT 'day' CHECK (earnings_window IN ('day', 'week', 'month'));
ALTER TABLE work_links ADD COLUMN sim_day INTEGER NOT NULL DEFAULT 16 CHECK (sim_day >= 0 AND sim_day <= 27);
ALTER TABLE work_links ADD COLUMN preview_empty INTEGER NOT NULL DEFAULT 0 CHECK (preview_empty IN (0, 1));

CREATE TABLE work_shifts (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id),
  sim_month        INTEGER NOT NULL,
  day_index        INTEGER NOT NULL CHECK (day_index >= 0 AND day_index <= 27),
  label            TEXT NOT NULL,
  start_time       TEXT NOT NULL,
  end_time         TEXT NOT NULL,
  hours_hundredths INTEGER NOT NULL CHECK (hours_hundredths > 0),
  hourly_rate      INTEGER NOT NULL CHECK (hourly_rate > 0),
  earned_amount    INTEGER NOT NULL DEFAULT 0 CHECK (earned_amount >= 0),
  status           TEXT NOT NULL CHECK (status IN ('scheduled', 'in_progress', 'completed')),
  completed_at     INTEGER
);
CREATE INDEX idx_work_shifts_user ON work_shifts(user_id, sim_month, day_index);

CREATE TABLE earned_draws (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id),
  sim_month  INTEGER NOT NULL,
  day_index  INTEGER NOT NULL,
  amount     INTEGER NOT NULL CHECK (amount > 0),
  fee        INTEGER NOT NULL CHECK (fee >= 0),
  settled    INTEGER NOT NULL DEFAULT 0 CHECK (settled IN (0, 1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_earned_draws_user ON earned_draws(user_id, sim_month, settled);
