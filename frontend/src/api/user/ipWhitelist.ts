import { apiClient } from "../client";
import type { UserIPWhitelistEntry } from "../admin/ipAccess";

export interface UserIPWhitelistOverview {
  enabled: boolean;
  recharge_per_slot: number;
  max_slots_per_user: number;
  allow_manual_review: boolean;
  total_recharged: number;
  auto_quota: number;
  approved_count: number;
  pending_count: number;
  remaining_auto_slots: number;
  current_client_ip: string;
  entries: UserIPWhitelistEntry[];
}

export async function getMyIPWhitelist(): Promise<UserIPWhitelistOverview> {
  const { data } = await apiClient.get<UserIPWhitelistOverview>("/user/ip-whitelist");
  return data;
}

export async function submitMyIPWhitelist(payload: {
  ip: string;
  note?: string;
}): Promise<{ entry: UserIPWhitelistEntry; overview: UserIPWhitelistOverview }> {
  const { data } = await apiClient.post<{
    entry: UserIPWhitelistEntry;
    overview: UserIPWhitelistOverview;
  }>("/user/ip-whitelist", payload);
  return data;
}

export async function deleteMyIPWhitelist(id: string): Promise<UserIPWhitelistOverview> {
  const { data } = await apiClient.delete<UserIPWhitelistOverview>(
    `/user/ip-whitelist/${encodeURIComponent(id)}`,
  );
  return data;
}
