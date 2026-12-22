-- System ledger accounts (one set per supported currency) and the anonymised
-- loan catalogue. Migration 0003 rewrites titles to public refs and seeds the pot.
-- Borrower columns never hold real names; 0003 replaces the placeholders below.

INSERT INTO ledger_accounts (id, owner_user_id, kind, currency, allow_negative, balance, created_at) VALUES
  -- Source of the sandbox-only welcome grant (test money; would not exist with a partner).
  ('system:promotions:GBP', NULL, 'system_promotions', 'GBP', 1, 0, 0),
  ('system:promotions:USD', NULL, 'system_promotions', 'USD', 1, 0, 0),
  -- Interest booked on credit drawdowns (income) and rebated on early settlement.
  ('system:interest_income:GBP', NULL, 'system_interest_income', 'GBP', 1, 0, 0),
  ('system:interest_income:USD', NULL, 'system_interest_income', 'USD', 1, 0, 0),
  -- Interest paid to investors by (fictional) borrowers.
  ('system:borrower_interest:GBP', NULL, 'system_borrower_interest', 'GBP', 1, 0, 0),
  ('system:borrower_interest:USD', NULL, 'system_borrower_interest', 'USD', 1, 0, 0),
  -- Withdrawals reserved from wallets while the provider processes them. Never negative.
  ('system:payouts_in_flight:GBP', NULL, 'system_payouts_in_flight', 'GBP', 0, 0, 0),
  ('system:payouts_in_flight:USD', NULL, 'system_payouts_in_flight', 'USD', 0, 0, 0),
  -- Counter-account for "reset demo" so balances are zeroed by new entries, not deletes.
  ('system:demo_reset:GBP', NULL, 'system_demo_reset', 'GBP', 1, 0, 0),
  ('system:demo_reset:USD', NULL, 'system_demo_reset', 'USD', 1, 0, 0),
  -- Mirror of money held at each provider (negative = held for clients).
  ('external:sandbox:GBP', NULL, 'external_provider', 'GBP', 1, 0, 0),
  ('external:sandbox:USD', NULL, 'external_provider', 'USD', 1, 0, 0),
  ('external:partner:GBP', NULL, 'external_provider', 'GBP', 1, 0, 0),
  ('external:partner:USD', NULL, 'external_provider', 'USD', 1, 0, 0);

INSERT INTO opportunities (id, template_id, round, title, borrower, category, location, summary, purpose, currency, target, raised, rate_bps, term, band, emoji, status, created_at) VALUES
  ('bakery-oven', 'bakery-oven', 1, 'New deck oven for a neighbourhood bakery', 'Rise & Crumb (fictional)', 'Small business', 'Peckham, London',
   'A two-person bakery wants a second oven to double its morning bake.', 'Equipment purchase. Repaid monthly from wholesale bread orders.',
   'GBP', 450000, 318000, 620, 6, 'A', '🥖', 'open', 0),
  ('solar-coop', 'solar-coop', 1, 'Rooftop solar for a community hall', 'Hillside Community Energy (fictional)', 'Community energy', 'Sheffield',
   'Panels on a volunteer-run hall, repaid from lower energy bills.', 'Installation costs. Repaid from bill savings and export income.',
   'GBP', 1200000, 540000, 550, 12, 'A', '☀️', 'open', 0),
  ('cargo-bike', 'cargo-bike', 1, 'Electric cargo bikes for local deliveries', 'Pedal Parcel Co. (fictional)', 'Small business', 'Bristol',
   'A courier start-up adding three e-cargo bikes to its fleet.', 'Vehicle purchase. Repaid from delivery contracts.',
   'GBP', 900000, 270000, 850, 9, 'B', '🚲', 'open', 0),
  ('salon-refit', 'salon-refit', 1, 'Accessible refit for a barbershop', 'Fade Lab (fictional)', 'Small business', 'Birmingham',
   'Step-free entrance and a second chair for a busy high-street barber.', 'Refurbishment. Repaid from increased bookings.',
   'GBP', 600000, 450000, 790, 6, 'B', '💈', 'open', 0),
  ('market-stall', 'market-stall', 1, 'Stock for a street-food market stall', 'Jollof Junction (fictional)', 'Sole trader', 'Manchester',
   'Seasonal stock and a gazebo for a weekend market trader.', 'Working capital. Higher risk: income varies with footfall.',
   'GBP', 250000, 95000, 1120, 3, 'C', '🍲', 'open', 0),
  ('studio-gear', 'studio-gear', 1, 'Recording kit for a youth music studio', 'Northside Sound (fictional)', 'Social enterprise', 'Leeds',
   'Microphones and interfaces for after-school music sessions.', 'Equipment. Repaid from studio hire. Newer organisation.',
   'GBP', 350000, 60000, 1240, 12, 'C', '🎙️', 'open', 0);
