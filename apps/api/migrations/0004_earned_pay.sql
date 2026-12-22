-- Earned Pay / Link Work (demo earned-wage access) backed by the Kalo Pot.
-- Worker and employer identities stay on this table and are never copied into
-- lender-facing opportunity or portfolio payloads.

CREATE TABLE work_links (
  user_id           TEXT PRIMARY KEY REFERENCES users(id),
  connector         TEXT NOT NULL CHECK (connector IN ('adp', 'workday', 'gusto', 'sage', 'open_banking')),
  hours_hundredths  INTEGER NOT NULL CHECK (hours_hundredths >= 0),
  hourly_rate       INTEGER NOT NULL CHECK (hourly_rate > 0),
  earned            INTEGER NOT NULL CHECK (earned >= 0),
  drawn             INTEGER NOT NULL DEFAULT 0 CHECK (drawn >= 0),
  expected_pay      INTEGER NOT NULL CHECK (expected_pay >= 0),
  linked_at         INTEGER NOT NULL
);

-- Anonymised payroll-backed slice inside the pot. No worker or employer name.
INSERT INTO opportunities (id, template_id, round, title, borrower, category, location, summary, purpose, currency, target, raised, rate_bps, term, band, emoji, status, created_at, public_ref, kyc_verified, affordability_verified)
VALUES (
  'ewa-pool', 'ewa-pool', 1, 'Payroll-Backed Earned Wages · Verified Hours', 'Verified borrower',
  'Payroll-Backed Earned Wages', '',
  'Verified hours. Payroll-backed earned wages. Worker and employer identities stay hidden from lenders.',
  'Earned wage access, repaid by payday deduction. Identity and work verification completed by Kalo.',
  'GBP', 800000, 120000, 480, 1, 'A', '', 'open', 0, 'A-1108', 1, 1
);
