-- 工单申请开票支持（固定开票项目：信息技术服务费，支持单笔/多笔已付订单合并开票与唯一锁防重）
SET LOCAL lock_timeout = '5s';

ALTER TABLE support_tickets DROP CONSTRAINT IF EXISTS support_tickets_category_check;
ALTER TABLE support_tickets
    ADD CONSTRAINT support_tickets_category_check
    CHECK (category IN ('billing', 'api_error', 'account', 'subsite', 'invoice', 'other'));

CREATE TABLE IF NOT EXISTS support_ticket_invoices (
    id BIGSERIAL PRIMARY KEY,
    ticket_id BIGINT NOT NULL UNIQUE REFERENCES support_tickets(id) ON DELETE CASCADE,
    invoice_type VARCHAR(24) NOT NULL
        CHECK (invoice_type IN ('personal_normal', 'company_normal', 'company_special')),
    item_name VARCHAR(120) NOT NULL DEFAULT '信息技术服务费',
    title VARCHAR(200) NOT NULL,
    tax_id VARCHAR(64) NOT NULL DEFAULT '',
    receive_email VARCHAR(255) NOT NULL,
    bank_name VARCHAR(120) NOT NULL DEFAULT '',
    bank_account VARCHAR(80) NOT NULL DEFAULT '',
    company_address VARCHAR(255) NOT NULL DEFAULT '',
    company_phone VARCHAR(64) NOT NULL DEFAULT '',
    remark VARCHAR(255) NOT NULL DEFAULT '',
    total_amount DECIMAL(20,2) NOT NULL CHECK (total_amount > 0),
    order_count INT NOT NULL DEFAULT 0 CHECK (order_count > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_ticket_invoice_orders (
    id BIGSERIAL PRIMARY KEY,
    ticket_id BIGINT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    payment_order_id BIGINT NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT,
    order_no VARCHAR(80) NOT NULL DEFAULT '',
    order_type VARCHAR(32) NOT NULL DEFAULT 'balance',
    pay_amount DECIMAL(20,2) NOT NULL CHECK (pay_amount > 0),
    paid_at TIMESTAMPTZ NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'released')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ticket_invoice_orders_active
    ON support_ticket_invoice_orders (payment_order_id)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_ticket_invoice_orders_ticket
    ON support_ticket_invoice_orders (ticket_id, id ASC);

CREATE TABLE IF NOT EXISTS user_invoice_profiles (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invoice_type VARCHAR(24) NOT NULL
        CHECK (invoice_type IN ('personal_normal', 'company_normal', 'company_special')),
    title VARCHAR(200) NOT NULL,
    tax_id VARCHAR(64) NOT NULL DEFAULT '',
    receive_email VARCHAR(255) NOT NULL,
    bank_name VARCHAR(120) NOT NULL DEFAULT '',
    bank_account VARCHAR(80) NOT NULL DEFAULT '',
    company_address VARCHAR(255) NOT NULL DEFAULT '',
    company_phone VARCHAR(64) NOT NULL DEFAULT '',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_invoice_profiles_user
    ON user_invoice_profiles (user_id, is_default DESC, updated_at DESC, id DESC);
