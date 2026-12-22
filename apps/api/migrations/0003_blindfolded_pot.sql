-- Blindfolded lending + constant Kalo Pot.
-- Lender-facing catalogue is rewritten so demo data never stores borrower PII.
-- Internal `borrower` / `location` columns remain for schema compatibility but
-- hold only anonymised placeholders.

ALTER TABLE opportunities ADD COLUMN public_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE opportunities ADD COLUMN kyc_verified INTEGER NOT NULL DEFAULT 1;
ALTER TABLE opportunities ADD COLUMN affordability_verified INTEGER NOT NULL DEFAULT 1;

-- Rewrite every round of the original demo catalogue to anonymous consumer loans.
UPDATE opportunities SET
  public_ref = 'A-4821', title = CASE WHEN round > 1 THEN 'Loan #A-4821 · R' || round ELSE 'Loan #A-4821' END,
  borrower = 'Verified borrower', category = 'Home Improvement', location = '',
  summary = 'Verified borrower. Identity and affordability checked by Kalo. Purpose: home repairs and insulation.',
  purpose = 'Home improvement. Identity (KYC) and affordability verified behind the scenes.',
  emoji = ''
WHERE template_id = 'bakery-oven';

UPDATE opportunities SET
  public_ref = 'A-1904', title = CASE WHEN round > 1 THEN 'Loan #A-1904 · R' || round ELSE 'Loan #A-1904' END,
  borrower = 'Verified borrower', category = 'Education', location = '',
  summary = 'Verified borrower. Identity and affordability checked by Kalo. Purpose: course fees and study materials.',
  purpose = 'Education. Identity (KYC) and affordability verified behind the scenes.',
  emoji = ''
WHERE template_id = 'solar-coop';

UPDATE opportunities SET
  public_ref = 'B-7730', title = CASE WHEN round > 1 THEN 'Loan #B-7730 · R' || round ELSE 'Loan #B-7730' END,
  borrower = 'Verified borrower', category = 'Vehicle', location = '',
  summary = 'Verified borrower. Identity and affordability checked by Kalo. Purpose: reliable transport for work.',
  purpose = 'Vehicle. Identity (KYC) and affordability verified behind the scenes.',
  emoji = ''
WHERE template_id = 'cargo-bike';

UPDATE opportunities SET
  public_ref = 'B-2518', title = CASE WHEN round > 1 THEN 'Loan #B-2518 · R' || round ELSE 'Loan #B-2518' END,
  borrower = 'Verified borrower', category = 'Consolidation', location = '',
  summary = 'Verified borrower. Identity and affordability checked by Kalo. Purpose: combine existing credit into one plan.',
  purpose = 'Debt consolidation. Identity (KYC) and affordability verified behind the scenes.',
  emoji = ''
WHERE template_id = 'salon-refit';

UPDATE opportunities SET
  public_ref = 'C-6402', title = CASE WHEN round > 1 THEN 'Loan #C-6402 · R' || round ELSE 'Loan #C-6402' END,
  borrower = 'Verified borrower', category = 'Working Capital', location = '',
  summary = 'Verified borrower. Identity and affordability checked by Kalo. Purpose: short-term cash-flow support.',
  purpose = 'Working capital. Identity (KYC) and affordability verified behind the scenes.',
  emoji = ''
WHERE template_id = 'market-stall';

UPDATE opportunities SET
  public_ref = 'C-9188', title = CASE WHEN round > 1 THEN 'Loan #C-9188 · R' || round ELSE 'Loan #C-9188' END,
  borrower = 'Verified borrower', category = 'Medical', location = '',
  summary = 'Verified borrower. Identity and affordability checked by Kalo. Purpose: planned medical costs.',
  purpose = 'Medical. Identity (KYC) and affordability verified behind the scenes.',
  emoji = ''
WHERE template_id = 'studio-gear';

-- Constant money pot accounts. Cash sits in kalo_pot; loan_book is the receivable;
-- pot_claims is the liability to lenders; pot_reserve seeds demo marketplace liquidity.
INSERT INTO ledger_accounts (id, owner_user_id, kind, currency, allow_negative, balance, created_at) VALUES
  ('system:kalo_pot:GBP', NULL, 'system_kalo_pot', 'GBP', 0, 0, 0),
  ('system:kalo_pot:USD', NULL, 'system_kalo_pot', 'USD', 0, 0, 0),
  ('system:loan_book:GBP', NULL, 'system_loan_book', 'GBP', 1, 0, 0),
  ('system:loan_book:USD', NULL, 'system_loan_book', 'USD', 1, 0, 0),
  ('system:pot_claims:GBP', NULL, 'system_pot_claims', 'GBP', 1, 0, 0),
  ('system:pot_claims:USD', NULL, 'system_pot_claims', 'USD', 1, 0, 0),
  ('system:pot_reserve:GBP', NULL, 'system_pot_reserve', 'GBP', 1, 0, 0),
  ('system:pot_reserve:USD', NULL, 'system_pot_reserve', 'USD', 1, 0, 0);

-- Seed £25,000 of simulated marketplace liquidity so instant draws work in the demo.
INSERT INTO journal_entries (id, user_id, kind, description, currency, created_at)
VALUES ('je_pot_seed_gbp', NULL, 'pot_seed', 'Demo Kalo Pot seed liquidity', 'GBP', 0);
INSERT INTO postings (entry_id, account_id, amount, currency, created_at) VALUES
  ('je_pot_seed_gbp', 'system:pot_reserve:GBP', -2500000, 'GBP', 0),
  ('je_pot_seed_gbp', 'system:kalo_pot:GBP', 2500000, 'GBP', 0);
INSERT INTO journal_entry_totals (entry_id, total, posting_count)
SELECT 'je_pot_seed_gbp', COALESCE(SUM(amount), 0), COUNT(*) FROM postings WHERE entry_id = 'je_pot_seed_gbp';
