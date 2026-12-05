ALTER TABLE support_tickets DROP CONSTRAINT IF EXISTS support_tickets_category_check;
ALTER TABLE support_tickets
    ADD CONSTRAINT support_tickets_category_check
    CHECK (category IN ('billing', 'api_error', 'account', 'subsite', 'invoice', 'ip_whitelist', 'other'));
