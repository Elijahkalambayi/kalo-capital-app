-- Multi-role profiles, punch-verified shifts, and tips/bonuses kept out of instant pay.

ALTER TABLE users ADD COLUMN roles TEXT NOT NULL DEFAULT '[]';

UPDATE users SET roles = CASE goal
  WHEN 'invest' THEN '["lender"]'
  WHEN 'credit' THEN '["borrower","credit_builder"]'
  WHEN 'save' THEN '["borrower"]'
  WHEN 'learn' THEN '["borrower","lender"]'
  ELSE '[]'
END;

ALTER TABLE work_shifts ADD COLUMN punched_in INTEGER NOT NULL DEFAULT 0 CHECK (punched_in IN (0, 1));
ALTER TABLE work_shifts ADD COLUMN punched_out INTEGER NOT NULL DEFAULT 0 CHECK (punched_out IN (0, 1));
ALTER TABLE work_shifts ADD COLUMN tips_amount INTEGER NOT NULL DEFAULT 0 CHECK (tips_amount >= 0);
ALTER TABLE work_shifts ADD COLUMN bonus_amount INTEGER NOT NULL DEFAULT 0 CHECK (bonus_amount >= 0);

UPDATE work_shifts SET punched_in = 1, punched_out = 1 WHERE status = 'completed';
UPDATE work_shifts SET punched_in = 1 WHERE status = 'in_progress';
