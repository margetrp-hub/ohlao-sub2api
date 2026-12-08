ALTER TABLE groups
  ADD COLUMN IF NOT EXISTS is_activity_group BOOLEAN NOT NULL DEFAULT FALSE;

-- 为现有已按命名归类的活动/特惠/福利/免费分组预勾一次，升级无缝衔接；此后完全由后台手动勾选控制
UPDATE groups
SET is_activity_group = TRUE
WHERE is_activity_group = FALSE
  AND deleted_at IS NULL
  AND (
    name ~* '(活动|特价|特惠|限时|福利|免费|promo|event|bonus|free)'
    OR COALESCE(description, '') ~* '(活动|特价|特惠|限时|福利|免费|promo|event|bonus|free)'
  );
