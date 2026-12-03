-- 分站独立工单发起最低余额门槛（0 = 不限制）
SET LOCAL lock_timeout = '5s';

ALTER TABLE subsites ADD COLUMN IF NOT EXISTS ticket_min_balance NUMERIC(20, 8) NOT NULL DEFAULT 0;
