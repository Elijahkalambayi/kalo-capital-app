-- Employer Pilot Portal: invite-code job linking, staff roster, shift CSV sync
-- and payday deduction sheets. All employer and payroll connections are simulated.

CREATE TABLE employers (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  invite_code        TEXT NOT NULL UNIQUE,
  work_email_domain  TEXT NOT NULL,
  pay_cycle          TEXT NOT NULL CHECK (pay_cycle IN ('weekly', 'fortnightly', 'monthly')),
  hourly_rate        INTEGER NOT NULL CHECK (hourly_rate > 0),
  status             TEXT NOT NULL DEFAULT 'pilot' CHECK (status IN ('pilot')),
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE TABLE employer_staff (
  employer_id  TEXT NOT NULL REFERENCES employers(id),
  user_id      TEXT NOT NULL REFERENCES users(id),
  work_email   TEXT,
  verified     INTEGER NOT NULL DEFAULT 1 CHECK (verified IN (0, 1)),
  hourly_rate  INTEGER NOT NULL CHECK (hourly_rate > 0),
  linked_via   TEXT NOT NULL CHECK (linked_via IN ('invite_code', 'work_email')),
  linked_at    INTEGER NOT NULL,
  PRIMARY KEY (employer_id, user_id)
);
CREATE INDEX idx_employer_staff_user ON employer_staff(user_id);
CREATE UNIQUE INDEX idx_employer_staff_one_job ON employer_staff(user_id);

ALTER TABLE work_links ADD COLUMN employer_id TEXT;
ALTER TABLE work_links ADD COLUMN pay_cycle TEXT;
ALTER TABLE work_links ADD COLUMN shift_sync_method TEXT;
ALTER TABLE work_links ADD COLUMN work_email TEXT;

INSERT INTO employers (id, name, invite_code, work_email_domain, pay_cycle, hourly_rate, status, created_at, updated_at)
VALUES
  ('emp_northgate', 'Northgate Logistics Ltd', 'KALO-DEMO', 'northgate-logistics.example', 'monthly', 1350, 'pilot', 0, 0),
  ('emp_apex', 'Apex Hospitality Group', 'APEX-LON', 'apex-hospitality.example', 'weekly', 1200, 'pilot', 0, 0);
