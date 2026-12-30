import { apiRequest, extractList } from '../transport'

export type MCPAccessScope = 'user' | 'admin'

export interface MCPGrant {
  id: string
  client_id: string
  client_name: string
  scope: MCPAccessScope
  read_only: boolean
  created_at: string
  expires_at: string
  last_used_at: string | null
  revoked_at: string | null
  invalidated: boolean
}

export interface MCPAuthorization {
  response_type: string
  client_id: string
  redirect_uri: string
  scope?: string
  state?: string
  code_challenge: string
  code_challenge_method: string
  resource: string
}

export interface MCPConsent {
  client_id: string
  client_name: string
  redirect_uri: string
  resource: string
  scope: 'mcp'
}

export interface MCPAuthorizationDecision {
  authorization: MCPAuthorization
  approved: boolean
  scope: MCPAccessScope
  read_only: boolean
}

export const mcpDomain = {
  getConnectionConfig(signal?: AbortSignal): Promise<{ resource: string }> {
    return apiRequest<{ resource: string }>('/user/mcp/config', { signal })
  },
  async listGrants(signal?: AbortSignal): Promise<MCPGrant[]> {
    return extractList<MCPGrant>(await apiRequest<unknown>('/user/mcp/grants', { signal }))
  },
  revokeGrant(id: string): Promise<void> {
    return apiRequest<void>(`/user/mcp/grants/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
  previewAuthorization(authorization: MCPAuthorization): Promise<MCPConsent> {
    return apiRequest<MCPConsent>('/user/mcp/authorize', {
      params: authorization as unknown as Record<string, string>,
    })
  },
  authorize(input: MCPAuthorizationDecision): Promise<{ redirect_url: string }> {
    return apiRequest<{ redirect_url: string }>('/user/mcp/authorize', {
      method: 'POST',
      body: input,
    })
  },
}
