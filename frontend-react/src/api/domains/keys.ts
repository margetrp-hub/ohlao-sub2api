import { apiRequest } from '../transport'
import type {
  ApiKey,
  ApiKeyDailyUsageResponse,
  ApiKeyPaginated,
  BatchApiKeysUsageResponse,
  CreateApiKeyRequest,
  UpdateApiKeyRequest,
} from '../contracts/keys'

export interface BulkUpdateApiKeysResult {
  succeededIds: number[]
  failures: Array<{ id: number; error: unknown }>
}

export const keysDomain = {
  list(
    page = 1,
    pageSize = 20,
    filters?: {
      search?: string
      status?: string
      group_id?: number | string
      sort_by?: string
      sort_order?: 'asc' | 'desc'
    },
    signal?: AbortSignal,
  ): Promise<ApiKeyPaginated> {
    const params: Record<string, string | number> = { page, page_size: pageSize }
    if (filters?.search) params.search = filters.search
    if (filters?.status) params.status = filters.status
    if (filters?.group_id !== undefined && filters.group_id !== '') params.group_id = filters.group_id
    if (filters?.sort_by) params.sort_by = filters.sort_by
    if (filters?.sort_order) params.sort_order = filters.sort_order
    return apiRequest<ApiKeyPaginated>('/keys', { params, signal })
  },
  getById(id: number, signal?: AbortSignal): Promise<ApiKey> {
    return apiRequest<ApiKey>(`/keys/${id}`, { signal })
  },
  create(payload: CreateApiKeyRequest): Promise<ApiKey> {
    return apiRequest<ApiKey>('/keys', { method: 'POST', body: payload })
  },
  update(id: number, payload: UpdateApiKeyRequest): Promise<ApiKey> {
    return apiRequest<ApiKey>(`/keys/${id}`, { method: 'PUT', body: payload })
  },
  async bulkUpdate(ids: number[], updates: UpdateApiKeyRequest): Promise<BulkUpdateApiKeysResult> {
    const uniqueIds = [...new Set(ids)]
    const result: BulkUpdateApiKeysResult = { succeededIds: [], failures: [] }
    for (let offset = 0; offset < uniqueIds.length; offset += 5) {
      const batch = uniqueIds.slice(offset, offset + 5)
      const responses = await Promise.allSettled(batch.map((id) => this.update(id, updates)))
      responses.forEach((response, index) => {
        if (response.status === 'fulfilled') result.succeededIds.push(batch[index])
        else result.failures.push({ id: batch[index], error: response.reason })
      })
    }
    return result
  },
  deleteKey(id: number): Promise<{ message: string }> {
    return apiRequest<{ message: string }>(`/keys/${id}`, { method: 'DELETE' })
  },
  toggleStatus(id: number, status: 'active' | 'inactive'): Promise<ApiKey> {
    return this.update(id, { status })
  },
  getBatchUsage(apiKeyIds: number[], signal?: AbortSignal): Promise<BatchApiKeysUsageResponse> {
    return apiRequest<BatchApiKeysUsageResponse>('/usage/dashboard/api-keys-usage', {
      method: 'POST',
      body: { api_key_ids: apiKeyIds },
      signal,
    })
  },
  getDailyUsage(apiKeyId: number, days = 30, signal?: AbortSignal): Promise<ApiKeyDailyUsageResponse> {
    return apiRequest<ApiKeyDailyUsageResponse>(`/user/api-keys/${apiKeyId}/usage/daily`, {
      params: { days },
      signal,
    })
  },
}
