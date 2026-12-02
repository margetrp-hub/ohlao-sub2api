-- 工单系统核心表（支持主站/分站三方流转、私有截图附件、未读状态及站长转交）：
--   1. support_tickets: 工单主表（工单号、租户归属、受理域、状态、分类、优先级、未读标记与转交记录）；
--   2. support_ticket_messages: 工单对话流（含用户/站长/超管/系统消息及内部备注标记）；
--   3. support_ticket_attachments: 私有截图附件元数据（按 storage_key 持久化在 data/tickets/）。
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS support_tickets (
    id BIGSERIAL PRIMARY KEY,
    ticket_no VARCHAR(40) NOT NULL UNIQUE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subsite_id BIGINT NULL REFERENCES subsites(id) ON DELETE SET NULL,
    handler_scope VARCHAR(24) NOT NULL DEFAULT 'admin'
        CHECK (handler_scope IN ('admin', 'subsite_owner')),
    escalated_at TIMESTAMPTZ NULL,
    escalated_by BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    escalation_note TEXT NOT NULL DEFAULT '',
    category VARCHAR(32) NOT NULL DEFAULT 'other'
        CHECK (category IN ('billing', 'api_error', 'account', 'subsite', 'other')),
    priority VARCHAR(16) NOT NULL DEFAULT 'normal'
        CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status VARCHAR(24) NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')),
    subject VARCHAR(200) NOT NULL DEFAULT '',
    related_order_no VARCHAR(100) NOT NULL DEFAULT '',
    related_request_id VARCHAR(120) NOT NULL DEFAULT '',
    last_reply_at TIMESTAMPTZ NULL,
    last_reply_role VARCHAR(24) NOT NULL DEFAULT 'user'
        CHECK (last_reply_role IN ('user', 'subsite_owner', 'admin', 'system')),
    user_unread BOOLEAN NOT NULL DEFAULT FALSE,
    staff_unread BOOLEAN NOT NULL DEFAULT TRUE,
    resolved_at TIMESTAMPTZ NULL,
    closed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_ticket_messages (
    id BIGSERIAL PRIMARY KEY,
    ticket_id BIGINT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    sender_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_role VARCHAR(24) NOT NULL
        CHECK (sender_role IN ('user', 'subsite_owner', 'admin', 'system')),
    body TEXT NOT NULL DEFAULT '',
    is_internal_note BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_ticket_attachments (
    id BIGSERIAL PRIMARY KEY,
    ticket_id BIGINT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    message_id BIGINT NULL REFERENCES support_ticket_messages(id) ON DELETE CASCADE,
    uploader_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL DEFAULT '',
    storage_key VARCHAR(255) NOT NULL UNIQUE,
    mime_type VARCHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_updated
    ON support_tickets (user_id, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_scope_status_updated
    ON support_tickets (handler_scope, status, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_subsite_status_updated
    ON support_tickets (subsite_id, status, updated_at DESC, id DESC)
    WHERE subsite_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_created
    ON support_ticket_messages (ticket_id, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_support_ticket_attachments_ticket_msg
    ON support_ticket_attachments (ticket_id, message_id, id ASC);

CREATE INDEX IF NOT EXISTS idx_support_ticket_attachments_orphan
    ON support_ticket_attachments (uploader_user_id, created_at ASC)
    WHERE ticket_id IS NULL;
