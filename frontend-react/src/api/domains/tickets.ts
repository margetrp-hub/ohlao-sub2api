import { apiBlobRequest, apiRequest } from '../transport'

export type TicketCategory =
  | 'billing'
  | 'api_error'
  | 'account'
  | 'subsite'
  | 'invoice'
  | 'ip_whitelist'
  | 'other'
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent'
export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed'
export type TicketInvoiceType = 'personal_normal' | 'company_normal' | 'company_special'

export interface TicketAttachment {
  id: number
  original_filename: string
  mime_type: string
  size_bytes: number
  created_at: string
}

export interface TicketMessage {
  id: number
  ticket_id: number
  sender_user_id: number
  sender_role: 'user' | 'subsite_owner' | 'admin' | 'system'
  sender_name?: string
  sender_email?: string
  body: string
  is_internal_note: boolean
  attachments?: TicketAttachment[]
  created_at: string
}

export interface SupportTicket {
  id: number
  ticket_no: string
  user_id?: number
  user_email?: string
  user_username?: string
  subsite_id?: number | null
  subsite_name?: string
  handler_scope?: 'admin' | 'subsite_owner'
  escalated_at?: string | null
  escalation_note?: string
  category: TicketCategory
  priority: TicketPriority
  status: TicketStatus
  subject: string
  related_order_no?: string
  related_request_id?: string
  last_reply_at?: string | null
  last_reply_role?: 'user' | 'subsite_owner' | 'admin' | 'system'
  user_unread: boolean
  staff_unread?: boolean
  message_count?: number
  created_at: string
  updated_at: string
  messages?: TicketMessage[]
}

export interface TicketSummary {
  total: number
  open: number
  in_progress: number
  waiting_user: number
  resolved: number
  closed: number
  unread: number
}

export interface InvoiceableOrder {
  order_id: number
  order_no: string
  order_type: string
  payment_type: string
  pay_amount: number
  invoiceable_amount: number
  paid_at?: string | null
  created_at: string
  already_invoiced: boolean
}

export interface InvoiceProfile {
  id?: number
  invoice_type: TicketInvoiceType
  title: string
  tax_id: string
  receive_email: string
  bank_name: string
  bank_account: string
  company_address: string
  company_phone: string
}

export interface InvoiceableOrdersResult {
  items: InvoiceableOrder[]
  last_profile?: InvoiceProfile | null
  saved_profiles?: InvoiceProfile[]
  default_item_name: string
}

export interface UserIPWhitelistEntry {
  id: string
  ip: string
  note?: string
  status: string
  created_at: string
}

export interface UserIPWhitelistOverview {
  enabled: boolean
  recharge_per_slot: number
  max_slots_per_user: number
  allow_manual_review: boolean
  total_recharged: number
  auto_quota: number
  approved_count: number
  pending_count: number
  remaining_auto_slots: number
  current_client_ip: string
  entries: UserIPWhitelistEntry[]
}

export const ticketsDomain = {
  list(
    params?: { page?: number; page_size?: number; status?: string; category?: string; search?: string },
    signal?: AbortSignal,
  ): Promise<{
    items: SupportTicket[]
    total: number
    page: number
    page_size: number
    pages?: number
    summary?: TicketSummary
  }> {
    return apiRequest('/tickets', { params, signal })
  },
  get(id: number, signal?: AbortSignal): Promise<SupportTicket> {
    return apiRequest<SupportTicket>(`/tickets/${id}`, { signal })
  },
  create(payload: {
    subject?: string
    category: TicketCategory
    priority: TicketPriority
    body?: string
    related_order_no?: string
    related_request_id?: string
    attachment_ids?: number[]
    invoice?: Record<string, unknown>
  }): Promise<SupportTicket> {
    return apiRequest<SupportTicket>('/tickets', { method: 'POST', body: payload })
  },
  reply(id: number, payload: { body: string; attachment_ids?: number[] }): Promise<TicketMessage> {
    return apiRequest<TicketMessage>(`/tickets/${id}/replies`, { method: 'POST', body: payload })
  },
  close(id: number): Promise<SupportTicket> {
    return apiRequest<SupportTicket>(`/tickets/${id}/close`, { method: 'POST' })
  },
  uploadScreenshot(file: File): Promise<TicketAttachment> {
    const form = new FormData()
    form.append('file', file)
    return apiRequest<TicketAttachment>('/tickets/attachments', { method: 'POST', rawBody: form })
  },
  fetchAttachmentBlob(attachmentId: number): Promise<Blob> {
    return apiBlobRequest(`/tickets/attachments/${attachmentId}`)
  },
  listInvoiceableOrders(signal?: AbortSignal): Promise<InvoiceableOrdersResult> {
    return apiRequest<InvoiceableOrdersResult>('/tickets/invoiceable-orders', { signal })
  },
  getIPWhitelist(signal?: AbortSignal): Promise<UserIPWhitelistOverview> {
    return apiRequest<UserIPWhitelistOverview>('/user/ip-whitelist', { signal })
  },
  submitIPWhitelist(payload: { ip: string; note?: string }): Promise<{ entry: UserIPWhitelistEntry; overview: UserIPWhitelistOverview }> {
    return apiRequest('/user/ip-whitelist', { method: 'POST', body: payload })
  },
  deleteIPWhitelist(id: string): Promise<UserIPWhitelistOverview> {
    return apiRequest<UserIPWhitelistOverview>(`/user/ip-whitelist/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}
