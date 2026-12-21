import { apiClient } from '../client'
import type {
  SupportTicket,
  TicketListResult,
  TicketMessage,
  TicketPriority,
  TicketStatus,
} from '../tickets'

export const adminTicketsAPI = {
  async list(params?: {
    page?: number
    page_size?: number
    scope?: string
    status?: string
    category?: string
    priority?: string
    search?: string
    unread?: boolean
  }): Promise<TicketListResult> {
    const { data } = await apiClient.get<TicketListResult>('/admin/tickets', { params })
    return data
  },

  async get(id: number): Promise<SupportTicket> {
    const { data } = await apiClient.get<SupportTicket>(`/admin/tickets/${id}`)
    return data
  },

  async reply(
    id: number,
    payload: {
      body: string
      is_internal_note?: boolean
      attachment_ids?: number[]
      next_status?: TicketStatus
    },
  ): Promise<TicketMessage> {
    const { data } = await apiClient.post<TicketMessage>(`/admin/tickets/${id}/replies`, payload)
    return data
  },

  async updateStatusOrPriority(
    id: number,
    payload: { status?: TicketStatus; priority?: TicketPriority },
  ): Promise<SupportTicket> {
    const { data } = await apiClient.put<SupportTicket>(`/admin/tickets/${id}/status`, payload)
    return data
  },

  async updateInvoiceFee(id: number, feeAmount: number): Promise<SupportTicket> {
    const { data } = await apiClient.put<SupportTicket>(`/admin/tickets/${id}/invoice-fee`, {
      fee_amount: feeAmount,
    })
    return data
  },
}

export default adminTicketsAPI
