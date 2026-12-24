CREATE TABLE plans (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, source TEXT NOT NULL, external_id TEXT, customer TEXT NOT NULL, customer_ref TEXT NOT NULL DEFAULT '', currency TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT, late INTEGER NOT NULL DEFAULT 0, prices TEXT NOT NULL, terms TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX plans_company_idx ON plans(company_id);
CREATE UNIQUE INDEX plans_external_unique ON plans(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE TABLE payouts (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, external_id TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, arrival_date TEXT NOT NULL, status TEXT NOT NULL, gross INTEGER, fees INTEGER, refunds INTEGER, other INTEGER);
CREATE UNIQUE INDEX payouts_external_unique ON payouts(company_id, external_id);
CREATE TABLE stripe_connections (company_id TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE, key_cipher TEXT NOT NULL, hint TEXT NOT NULL, live INTEGER NOT NULL, last_synced_at TEXT, last_error TEXT NOT NULL DEFAULT '', skipped TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
ALTER TABLE companies ADD COLUMN tax_reserve INTEGER;
ALTER TABLE companies ADD COLUMN tax_reserve_date TEXT;
ALTER TABLE companies ADD COLUMN spending_rules TEXT;
