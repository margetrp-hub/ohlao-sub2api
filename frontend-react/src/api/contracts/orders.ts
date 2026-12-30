export interface PaymentOrder {
  id: number
  out_trade_no: string
  order_type: 'balance' | 'subscription' | string
  amount: number
  pay_amount: number
  bonus_amount?: number
  currency?: string
  fee_rate: number
  payment_type: string
  provider_instance_id?: string
  status: string
  created_at: string
  expires_at?: string
  paid_at?: string | null
  completed_at?: string | null
  refund_amount: number
  refund_requested_amount?: number
  refund_hold_amount?: number
  refund_fee_amount?: number
  refund_requested_at?: string | null
  refund_request_reason?: string | null
  refund_reason?: string | null
  subsite_review_status?: string | null
  subsite_review_note?: string | null
  user_appeal_reason?: string | null
}

export interface UserOrderSummary {
  total_count: number
  completed_count: number
  completed_amount: number
  pending_count: number
  refund_count: number
}

export interface MyOrdersResponse {
  items: PaymentOrder[]
  total: number
  page: number
  page_size: number
  pages?: number
  summary?: UserOrderSummary | null
}

export interface UserRefundableSummary {
  user_balance: number
  subsite_issued_net: number
  online_refundable_balance: number
  refund_fee_rate: number
  refund_review_hours: number
  is_subsite_user: boolean
}
