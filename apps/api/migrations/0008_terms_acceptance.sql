-- Record which Terms & Conditions version a person accepted at signup.
-- Existing demo accounts keep NULL values so older users are not blocked.

ALTER TABLE users ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER;
