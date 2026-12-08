-- 274_ohlao_subsite_default_theme.sql
-- Allow subsite owners to configure the default console appearance (palette & color mode)
-- for first-time visitors on their subsite domain.
ALTER TABLE subsites
    ADD COLUMN IF NOT EXISTS default_theme_palette VARCHAR(32) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS default_theme_mode VARCHAR(16) NOT NULL DEFAULT '';
