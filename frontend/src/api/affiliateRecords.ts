import { apiClient } from './client'
import type { PaginatedResponse } from '@/types'

export interface AffiliateRebateSummary {
 total_rebate: number
 currency: 'USD'
}
export interface UserRebateRecord {
 ledger_id: number
 invitee_email: string
 invitee_username: string
 rebate_amount: number
 source: 'order' | 'other'
 frozen_until: string | null
 created_at: string
}
export type UserRebatePage = PaginatedResponse<UserRebateRecord> & AffiliateRebateSummary
export interface RebateQuery { page?: number; page_size?: number; start_at?: string; end_at?: string; timezone?: string }
export async function getMyRebates(params: RebateQuery): Promise<UserRebatePage> {
 const { data } = await apiClient.get<UserRebatePage>('/user/aff/rebates', { params })
 return data
}
export function formatRebateUSD(value: number): string {
 return '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
}
