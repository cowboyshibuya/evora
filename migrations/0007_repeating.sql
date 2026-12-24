ALTER TABLE recurring_bills ADD COLUMN direction TEXT NOT NULL DEFAULT 'out';
ALTER TABLE recurring_bills ADD COLUMN end_date TEXT;
ALTER TABLE recurring_bills ADD COLUMN project TEXT NOT NULL DEFAULT '';
ALTER TABLE planned_items ADD COLUMN project TEXT NOT NULL DEFAULT '';
