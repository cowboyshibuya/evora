CREATE TABLE month_locks (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, month TEXT NOT NULL, snapshot TEXT NOT NULL, user_name TEXT NOT NULL, locked_at TEXT NOT NULL);
CREATE UNIQUE INDEX month_locks_unique ON month_locks(company_id, month);
CREATE TABLE locked_changes (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, month TEXT NOT NULL, record_id TEXT NOT NULL, title TEXT NOT NULL, action TEXT NOT NULL, before TEXT, after TEXT, user_name TEXT NOT NULL, changed_at TEXT NOT NULL);
CREATE INDEX locked_changes_company_idx ON locked_changes(company_id, month);
CREATE TABLE deadlines (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, title TEXT NOT NULL, date TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', document_id TEXT, created_at TEXT NOT NULL);
CREATE INDEX deadlines_company_idx ON deadlines(company_id, date);
CREATE TABLE api_tokens (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, hint TEXT NOT NULL, last_used_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX api_tokens_company_idx ON api_tokens(company_id);
