import { apiRequest } from '../transport'

export interface RedeemHistoryItem {
  id: number
  code: string
  type: string
  value: number
  status: string
  used_at: string
  created_at: string
  notes?: string
  group_id?: number
  validity_days?: number
  group?: { id: number; name: string }
}

export interface RedeemResult {
  message: string
  type: string
  value: number
  new_balance?: number
  new_concurrency?: number
  group_name?: string
  validity_days?: number
}

export interface RedeemHistoryPage {
  items: RedeemHistoryItem[]
  total: number
  page: number
  page_size: number
  pages?: number
}

export const redeemDomain = {
  redeem(code: string): Promise<RedeemResult> {
    return apiRequest<RedeemResult>('/redeem', { method: 'POST', body: { code } })
  },
  getHistory(page = 1, pageSize = 20, signal?: AbortSignal): Promise<RedeemHistoryPage> {
    return apiRequest<RedeemHistoryPage>('/redeem/history', {
      params: { page, page_size: pageSize },
      signal,
    })
  },
}
