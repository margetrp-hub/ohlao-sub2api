import { apiClient } from './client'
import type { PaginatedResponse } from '@/types'

export type TicketCategory = 'billing' | 'api_error' | 'account' | 'subsite' | 'invoice' | 'ip_whitelist' | 'other'
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent'
export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed'
export type TicketHandlerScope = 'admin' | 'subsite_owner'
export type TicketSenderRole = 'user' | 'subsite_owner' | 'admin' | 'system'
export type TicketInvoiceType = 'personal_normal' | 'company_normal' | 'company_special'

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
  invoice_ticket_no?: string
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
  is_default?: boolean
  updated_at?: string
}

export interface TicketInvoiceOrderItem {
  payment_order_id: number
  order_no: string
  order_type: string
  pay_amount: number
  paid_at?: string | null
  status: string
}

export interface TicketInvoiceInfo {
  invoice_type: TicketInvoiceType
  item_name: string
  title: string
  tax_id?: string
  receive_email: string
  bank_name?: string
  bank_account?: string
  company_address?: string
  company_phone?: string
  remark?: string
  orders_amount?: number
  fee_amount?: number
  total_amount: number
  order_count: number
  order_ids?: number[]
  orders?: TicketInvoiceOrderItem[]
  created_at: string
}

export interface InvoiceableOrdersResult {
  items: InvoiceableOrder[]
  last_profile?: InvoiceProfile | null
  saved_profiles?: InvoiceProfile[]
  default_item_name: string
}

export interface CreateTicketInvoicePayload {
  invoice_type: TicketInvoiceType
  title: string
  tax_id?: string
  receive_email: string
  bank_name?: string
  bank_account?: string
  company_address?: string
  company_phone?: string
  remark?: string
  fee_amount?: number
  save_profile?: boolean
  order_ids: number[]
}

export interface TicketAttachment {
  id: number
  ticket_id?: number
  message_id?: number
  uploader_user_id: number
  original_filename: string
  mime_type: string
  size_bytes: number
  created_at: string
}

export interface TicketMessage {
  id: number
  ticket_id: number
  sender_user_id: number
  sender_role: TicketSenderRole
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
  user_id: number
  user_email?: string
  user_username?: string
  subsite_id?: number | null
  subsite_name?: string
  handler_scope: TicketHandlerScope
  escalated_at?: string | null
  escalated_by?: number | null
  escalation_note?: string
  category: TicketCategory
  priority: TicketPriority
  status: TicketStatus
  subject: string
  related_order_no?: string
  related_request_id?: string
  last_reply_at?: string | null
  last_reply_role: TicketSenderRole
  user_unread: boolean
  staff_unread: boolean
  message_count?: number
  attachment_count?: number
  resolved_at?: string | null
  closed_at?: string | null
  created_at: string
  updated_at: string
  invoice?: TicketInvoiceInfo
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

export interface TicketListResult {
  items: SupportTicket[]
  summary: TicketSummary
  total: number
  page: number
  page_size: number
  pages: number
}

export async function listMyTickets(params?: {
  page?: number
  page_size?: number
  status?: string
  category?: string
  search?: string
}): Promise<PaginatedResponse<SupportTicket> & { summary?: TicketSummary }> {
  const { data } = await apiClient.get<PaginatedResponse<SupportTicket> & { summary?: TicketSummary }>('/tickets', { params })
  return data
}

export async function getMyTicketUnreadCount(): Promise<number> {
  const { data } = await apiClient.get<{ unread_count: number }>('/tickets/unread-count')
  return data?.unread_count ?? 0
}

export async function listInvoiceableOrders(): Promise<InvoiceableOrdersResult> {
  const { data } = await apiClient.get<InvoiceableOrdersResult>('/tickets/invoiceable-orders')
  return data
}

export async function saveInvoiceProfile(
  payload: Partial<InvoiceProfile> & {
    invoice_type: TicketInvoiceType
    title: string
    receive_email: string
  },
): Promise<InvoiceProfile> {
  const { data } = await apiClient.post<InvoiceProfile>('/tickets/invoice-profiles', payload)
  return data
}

export async function deleteInvoiceProfile(profileId: number): Promise<void> {
  await apiClient.delete(`/tickets/invoice-profiles/${profileId}`)
}

export async function createMyTicket(payload: {
  subject?: string
  category: TicketCategory
  priority: TicketPriority
  body?: string
  related_order_no?: string
  related_request_id?: string
  attachment_ids?: number[]
  invoice?: CreateTicketInvoicePayload
}): Promise<SupportTicket> {
  const { data } = await apiClient.post<SupportTicket>('/tickets', payload)
  return data
}

export async function getMyTicket(id: number): Promise<SupportTicket> {
  const { data } = await apiClient.get<SupportTicket>(`/tickets/${id}`)
  return data
}

export async function replyMyTicket(
  id: number,
  payload: { body: string; attachment_ids?: number[] },
): Promise<TicketMessage> {
  const { data } = await apiClient.post<TicketMessage>(`/tickets/${id}/replies`, payload)
  return data
}

export async function closeMyTicket(id: number): Promise<SupportTicket> {
  const { data } = await apiClient.post<SupportTicket>(`/tickets/${id}/close`)
  return data
}

export async function uploadTicketScreenshot(file: File): Promise<TicketAttachment> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await apiClient.post<TicketAttachment>('/tickets/attachments', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function fetchTicketAttachmentBlob(
  attachmentId: number,
  ticketId?: number,
  scope: 'user' | 'subsite' | 'admin' = 'user',
): Promise<Blob> {
  let url = `/tickets/attachments/${attachmentId}`
  if (ticketId && ticketId > 0) {
    url =
      scope === 'subsite'
        ? `/subsite-admin/tickets/${ticketId}/attachments/${attachmentId}`
        : `/tickets/${ticketId}/attachments/${attachmentId}`
  }
  const { data } = await apiClient.get<Blob>(url, { responseType: 'blob' })
  return data
}

export const ticketsAPI = {
  listMyTickets,
  getMyTicketUnreadCount,
  listInvoiceableOrders,
  saveInvoiceProfile,
  deleteInvoiceProfile,
  createMyTicket,
  getMyTicket,
  replyMyTicket,
  closeMyTicket,
  uploadTicketScreenshot,
  fetchTicketAttachmentBlob,
}

export default ticketsAPI
