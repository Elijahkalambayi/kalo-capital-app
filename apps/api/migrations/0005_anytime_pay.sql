-- Anytime Pay: one shared pot, flat worker access fees, no browsable loan book.
-- Pot mix books are internal ledger targets only. They are never listed to lenders.

ALTER TABLE work_links ADD COLUMN fees_owed INTEGER NOT NULL DEFAULT 0 CHECK (fees_owed >= 0);

INSERT INTO opportunities (id, template_id, round, title, borrower, category, location, summary, purpose, currency, target, raised, rate_bps, term, band, emoji, status, created_at, public_ref, kyc_verified, affordability_verified)
VALUES
  (
    'kalo-pot-core', 'kalo-pot-core', 1, 'Kalo Pot · Earned-Wage Core', 'Verified borrower',
    'Kalo Pot · Earned-Wage Core', '',
    'Shared pot position. Spread across verified anonymous worker wage draws.',
    'Anytime Pay funded by the blindfolded community pot.',
    'GBP', 100000000, 0, 520, 12, 'A', '', 'open', 0, 'A-1001', 1, 1
  ),
  (
    'kalo-pot-balanced', 'kalo-pot-balanced', 1, 'Kalo Pot · Balanced', 'Verified borrower',
    'Kalo Pot · Balanced', '',
    'Shared pot position. Spread across verified anonymous worker wage draws.',
    'Anytime Pay funded by the blindfolded community pot.',
    'GBP', 100000000, 0, 700, 12, 'B', '', 'open', 0, 'B-1002', 1, 1
  );
