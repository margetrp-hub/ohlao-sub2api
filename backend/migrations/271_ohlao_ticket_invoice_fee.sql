-- 开票工单支持额外填写加开票手续费（fee_amount），total_amount = 关联订单净额合计 + fee_amount
SET LOCAL lock_timeout = '5s';

ALTER TABLE support_ticket_invoices
    ADD COLUMN IF NOT EXISTS fee_amount DECIMAL(20,2) NOT NULL DEFAULT 0
    CHECK (fee_amount >= 0);
