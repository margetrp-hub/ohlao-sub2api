-- Add per-subsite SMTP relay configuration, custom login background media,
-- payment mode toggle (platform vs redeem_only + external purchase url),
-- and default show_main_announcements to FALSE to stop leaking main-site notices.

ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS smtp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS smtp_host VARCHAR(255) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS smtp_port INTEGER NOT NULL DEFAULT 587,
    ADD COLUMN IF NOT EXISTS smtp_username VARCHAR(255) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS smtp_password_encrypted TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS smtp_from_email VARCHAR(255) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS smtp_from_name VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS smtp_use_tls BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS login_media_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS login_media_type VARCHAR(16) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS payment_mode VARCHAR(32) NOT NULL DEFAULT 'platform',
    ADD COLUMN IF NOT EXISTS external_purchase_url TEXT NOT NULL DEFAULT '';

ALTER TABLE subsites
    ALTER COLUMN show_main_announcements SET DEFAULT FALSE;

UPDATE subsites
SET show_main_announcements = FALSE
WHERE show_main_announcements = TRUE;
