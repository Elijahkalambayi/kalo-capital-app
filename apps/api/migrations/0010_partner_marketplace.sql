-- Demo partner marketplace: fictional investment and insurance listings.
-- Pay-ins move test money from the wallet to partner and fee system accounts.

INSERT INTO ledger_accounts (id, owner_user_id, kind, currency, allow_negative, balance, created_at) VALUES
  ('system:marketplace_partners:GBP', NULL, 'system_marketplace_partners', 'GBP', 1, 0, 0),
  ('system:marketplace_partners:USD', NULL, 'system_marketplace_partners', 'USD', 1, 0, 0),
  ('system:marketplace_fees:GBP', NULL, 'system_marketplace_fees', 'GBP', 1, 0, 0),
  ('system:marketplace_fees:USD', NULL, 'system_marketplace_fees', 'USD', 1, 0, 0);

CREATE TABLE marketplace_partners (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  access_code   TEXT NOT NULL UNIQUE,
  created_at    INTEGER NOT NULL
);

CREATE TABLE marketplace_products (
  id                 TEXT PRIMARY KEY,
  partner_id         TEXT NOT NULL REFERENCES marketplace_partners(id),
  category           TEXT NOT NULL,
  name               TEXT NOT NULL,
  description        TEXT NOT NULL,
  min_amount         INTEGER NOT NULL CHECK (min_amount > 0),
  fee_bps            INTEGER NOT NULL DEFAULT 0 CHECK (fee_bps >= 0),
  fee_flat           INTEGER NOT NULL DEFAULT 0 CHECK (fee_flat >= 0),
  cost_label         TEXT NOT NULL,
  key_terms          TEXT NOT NULL,
  badge              TEXT NOT NULL CHECK (badge IN ('Sponsored', 'Partner')),
  illustrative_note  TEXT,
  status             TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX idx_marketplace_products_status ON marketplace_products(status, category);
CREATE INDEX idx_marketplace_products_partner ON marketplace_products(partner_id);

CREATE TABLE marketplace_holdings (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  product_id  TEXT NOT NULL REFERENCES marketplace_products(id),
  currency    TEXT NOT NULL CHECK (currency IN ('GBP', 'USD')),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  fee         INTEGER NOT NULL CHECK (fee >= 0),
  net         INTEGER NOT NULL CHECK (net > 0),
  sim_month   INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_marketplace_holdings_user ON marketplace_holdings(user_id, created_at DESC);

INSERT INTO marketplace_partners (id, name, access_code, created_at) VALUES
  ('ptr_demo_invest', 'Demo Invest Co', 'DEMO-INVEST', 0),
  ('ptr_demo_nest', 'Demo Nest Egg Ltd', 'DEMO-NEST', 0),
  ('ptr_demo_cover', 'Demo Cover Ltd', 'DEMO-COVER', 0),
  ('ptr_demo_shield', 'Demo Shield Insurance', 'DEMO-SHIELD', 0);

INSERT INTO marketplace_products (
  id, partner_id, category, name, description, min_amount, fee_bps, fee_flat, cost_label, key_terms, badge, illustrative_note, status, created_at, updated_at
) VALUES
  (
    'prd_demo_starter',
    'ptr_demo_invest',
    'investment',
    'Demo Starter Fund',
    'A made-up starter fund for the demo. You can pay in from £1 of test money.',
    100,
    0,
    0,
    'From £1.00 · no fee',
    '["You can add more later in this demo.","This is not a real fund.","You could get back less than you put in."]',
    'Partner',
    'A demo example might show a small change in value. Illustrative only. Not a promise of returns.',
    'published',
    0,
    0
  ),
  (
    'prd_demo_rainy',
    'ptr_demo_nest',
    'investment',
    'Demo Rainy Day Mix',
    'A made-up mix for spare test money. It is here so you can try paying into a partner listing.',
    500,
    50,
    0,
    'From £5.00 · 0.5% fee',
    '["Minimum £5.00 in this demo.","A 0.5% demo fee is taken from the amount you pay.","Capital can go down as well as up."]',
    'Sponsored',
    'Any upside shown in this demo is illustrative only.',
    'published',
    0,
    0
  ),
  (
    'prd_demo_phone',
    'ptr_demo_cover',
    'insurance',
    'Demo Phone Cover',
    'Made-up phone cover for the demo. Pay a test premium from your Kalo wallet.',
    499,
    0,
    50,
    'From £4.99 · £0.50 fee',
    '["This demo payment does not start real cover.","Cover would be provided by Demo Cover Ltd, not by Kalo.","Read the partner terms before you pay in a real product."]',
    'Partner',
    NULL,
    'published',
    0,
    0
  ),
  (
    'prd_demo_travel',
    'ptr_demo_shield',
    'insurance',
    'Demo Travel Cover',
    'Made-up travel cover for the demo. Use it to try paying a partner from your wallet.',
    799,
    0,
    0,
    'From £7.99 · no fee',
    '["This is a prototype listing, not a real policy.","Cover would be provided by Demo Shield Insurance, not by Kalo.","A real policy would have its own terms and exclusions."]',
    'Sponsored',
    NULL,
    'published',
    0,
    0
  );
