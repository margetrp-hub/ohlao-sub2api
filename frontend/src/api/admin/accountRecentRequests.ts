import { apiClient } from '@/api/client'
export interface AccountRequestSample {
 id: string
 request_id: string
 outcome: 'success' | 'error' | 'unknown'
 model: string
 status_code: number | null
 duration_ms: number | null
 reason: string
 created_at: string
}
export interface AccountRequestHistory {
 items: Record<string, AccountRequestSample[]>
 observed_at: string
 window_start: string
 coverage: string
}
export async function getAccountRecentRequests(accountIds: number[], signal?: AbortSignal): Promise<AccountRequestHistory> {
 const { data } = await apiClient.post<AccountRequestHistory>('/admin/account-health/recent-requests', {account_ids:accountIds}, {signal})
 return data
}
