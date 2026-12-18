-- Historical rows intentionally remain NULL. All diagnostic fields are admin-only.
SET LOCAL lock_timeout = '1s';
ALTER TABLE usage_logs ADD COLUMN IF NOT EXISTS scheduling_trace jsonb;
