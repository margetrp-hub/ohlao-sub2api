-- 非事务并发创建分站归属部分索引，避免在线建索引锁写
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_subsite_id
    ON users (subsite_id)
    WHERE subsite_id IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_announcements_subsite_id
    ON announcements (subsite_id)
    WHERE subsite_id IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payment_orders_subsite_id
    ON payment_orders (subsite_id)
    WHERE subsite_id IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_redeem_codes_subsite_id
    ON redeem_codes (subsite_id)
    WHERE subsite_id IS NOT NULL;
