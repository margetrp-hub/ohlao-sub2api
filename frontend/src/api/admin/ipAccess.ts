import { apiClient } from "../client";

export interface BlockedIPEntry {
  value: string;
  note: string;
  created_at: string;
  cf_rule_id?: string;
}

export interface InvalidAuthAbuseRuntimeSettings {
  enabled: boolean;
  threshold: number;
  window_seconds: number;
  block_seconds: number;
  capacity: number;
}

export interface InvalidAuthAbuseHealth {
  enabled: boolean;
  tracked: number;
  capacity: number;
  recorded: number;
  blocks: number;
  rejected: number;
  expired: number;
  overflowed: number;
  global_blocked: number;
}

export interface UserIPWhitelistPolicy {
  enabled: boolean;
  recharge_per_slot: number;
  max_slots_per_user: number;
  allow_manual_review: boolean;
  sync_whitelist_to_cloudflare: boolean;
}

export interface CloudflareIPSyncView {
  enabled: boolean;
  zone_id: string;
  api_token_configured: boolean;
  last_synced_at?: string;
  last_sync_status?: string;
  last_sync_message?: string;
}

export interface UserIPWhitelistEntry {
  id: string;
  user_id: number;
  user_email: string;
  ip: string;
  note: string;
  status: "approved" | "pending" | "rejected";
  auto_approved: boolean;
  cf_rule_id?: string;
  reject_reason?: string;
  created_at: string;
  reviewed_at?: string;
  reviewed_by?: number;
}

export interface CloudflareSyncResult {
  direction: "push" | "pull" | "both" | string;
  success: boolean;
  pulled_blocks: number;
  pushed_blocks: number;
  pushed_allows: number;
  deleted_rules: number;
  warnings: string[];
  message: string;
  synced_at: string;
}

export interface InboundIPAccessAdminView {
  enabled: boolean;
  trusted_ips: string[];
  blocked_ips: BlockedIPEntry[];
  invalid_auth_abuse: InvalidAuthAbuseRuntimeSettings;
  invalid_auth_abuse_health: InvalidAuthAbuseHealth;
  self_service: UserIPWhitelistPolicy;
  cloudflare: CloudflareIPSyncView;
  current_client_ip: string;
  encryption_key_configured: boolean;
  user_entries: UserIPWhitelistEntry[];
  sync_result?: CloudflareSyncResult;
}

export interface UpdateInboundIPAccessPayload {
  enabled: boolean;
  trusted_ips: string[];
  blocked_ips: BlockedIPEntry[];
  invalid_auth_abuse: InvalidAuthAbuseRuntimeSettings;
  self_service: UserIPWhitelistPolicy;
  cloudflare: {
    enabled: boolean;
    zone_id: string;
    api_token?: string;
    clear_api_token?: boolean;
  };
}

export async function getInboundIPAccessSettings(): Promise<InboundIPAccessAdminView> {
  const { data } = await apiClient.get<InboundIPAccessAdminView>(
    "/admin/settings/inbound-ip-access",
  );
  return data;
}

export async function updateInboundIPAccessSettings(
  payload: UpdateInboundIPAccessPayload,
): Promise<InboundIPAccessAdminView> {
  const { data } = await apiClient.put<InboundIPAccessAdminView>(
    "/admin/settings/inbound-ip-access",
    payload,
  );
  return data;
}

export async function syncInboundIPAccessCloudflare(
  direction: "push" | "pull" | "both" = "both",
): Promise<InboundIPAccessAdminView> {
  const { data } = await apiClient.post<InboundIPAccessAdminView>(
    "/admin/settings/inbound-ip-access/sync-cloudflare",
    { direction },
  );
  return data;
}

export async function reviewUserIPWhitelistEntry(
  id: string,
  action: "approve" | "reject" | "delete",
  reject_reason = "",
): Promise<{ entry?: UserIPWhitelistEntry; overview: InboundIPAccessAdminView }> {
  const { data } = await apiClient.post<{
    entry?: UserIPWhitelistEntry;
    overview: InboundIPAccessAdminView;
  }>(`/admin/settings/inbound-ip-access/requests/${encodeURIComponent(id)}/review`, {
    action,
    reject_reason,
  });
  return data;
}
