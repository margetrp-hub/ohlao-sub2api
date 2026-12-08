import { apiClient } from './client'

export interface UserPersonalAPIKey {
  id: string
  user_id: number
  name: string
  description: string
  key_prefix: string
  scopes: string[]
  allowed_ips: string[]
  enabled: boolean
  expires_at?: string | null
  last_used_at?: string | null
  last_used_ip?: string
  created_at: string
  updated_at: string
}

export interface ListPersonalAPIKeysResponse {
  items: UserPersonalAPIKey[]
  allowed_scopes: string[]
}

export interface CreatePersonalAPIKeyRequest {
  name: string
  description?: string
  scopes: string[]
  allowed_ips?: string[]
  expires_at?: string | null
  password: string
}

export interface CreatePersonalAPIKeyResponse {
  key: UserPersonalAPIKey
  plaintext_key: string
}

export interface UpdatePersonalAPIKeyRequest {
  name?: string
  description?: string
  scopes?: string[]
  allowed_ips?: string[]
  enabled?: boolean
  expires_at?: string | null
  clear_expiry?: boolean
}

export const personalKeysAPI = {
  async list(): Promise<ListPersonalAPIKeysResponse> {
    const { data } = await apiClient.get<ListPersonalAPIKeysResponse>('/user/personal-keys')
    return data
  },
  async create(payload: CreatePersonalAPIKeyRequest): Promise<CreatePersonalAPIKeyResponse> {
    const { data } = await apiClient.post<CreatePersonalAPIKeyResponse>('/user/personal-keys', payload)
    return data
  },
  async update(id: string, payload: UpdatePersonalAPIKeyRequest): Promise<UserPersonalAPIKey> {
    const { data } = await apiClient.patch<UserPersonalAPIKey>(`/user/personal-keys/${encodeURIComponent(id)}`, payload)
    return data
  },
  async revoke(id: string): Promise<{ revoked: boolean }> {
    const { data } = await apiClient.delete<{ revoked: boolean }>(`/user/personal-keys/${encodeURIComponent(id)}`)
    return data
  }
}

export default personalKeysAPI
