/**
 * 管理员私有 GPT 分组降智动态监控 API（严格仅管理员可用，不对外暴露）。
 */
import { apiClient } from '../client'

export type GPTDegradeStatus = 'healthy' | 'degraded' | 'suspected_downgrade' | 'error'

export interface GPTDegradeConfig {
  enabled: boolean
  show_in_ops: boolean
  interval_minutes: number
  model: string
  reasoning_effort: '' | 'low' | 'medium' | 'high'
  group_ids: number[]
  samples_per_group: number
  warn_score: number
  alert_score: number
  retention_hours: number
  updated_at?: string
}

export interface GPTDegradeProbeCheck {
  key: string
  title: string
  weight: number
  score: number
  passed: boolean
  expected: string
  actual: string
  response_model?: string
  reasoning_tokens: number
  output_tokens: number
  ttft_ms: number
  total_ms: number
  reason?: string
  raw_snippet?: string
}

export interface GPTDegradeGroupRun {
  run_id: string
  group_id: number
  group_name: string
  account_id: number
  account_name: string
  model: string
  response_model?: string
  score: number
  status: GPTDegradeStatus
  summary: string
  total_reasoning_tokens: number
  avg_ttft_ms: number
  total_duration_ms: number
  reasoning_drop_detected: boolean
  model_mismatch: boolean
  checked_at: string
  checks: GPTDegradeProbeCheck[]
}

export interface GPTDegradeGroupOption {
  id: number
  name: string
  platform: string
  rate_multiplier: number
  account_count: number
}

export interface GPTDegradeGroupView {
  group_id: number
  group_name: string
  rate_multiplier: number
  account_count: number
  latest?: GPTDegradeGroupRun
  history: GPTDegradeGroupRun[]
  avg_score_24h: number
  median_reasoning_24h: number
}

export interface GPTDegradeOverviewSummary {
  monitored_groups: number
  healthy_groups: number
  degraded_groups: number
  suspected_groups: number
  error_groups: number
  avg_score: number
  last_run_at?: string
  next_scheduled_run_at?: string
}

export interface GPTDegradeOverview {
  config: GPTDegradeConfig
  running: boolean
  summary: GPTDegradeOverviewSummary
  available_groups: GPTDegradeGroupOption[]
  groups: GPTDegradeGroupView[]
}

export interface GPTDegradeRunResponse {
  runs: GPTDegradeGroupRun[]
  overview: GPTDegradeOverview
}

export async function getOverview(): Promise<GPTDegradeOverview> {
  const { data } = await apiClient.get<GPTDegradeOverview>('/admin/gpt-degrade/overview')
  return data
}

export async function updateConfig(config: GPTDegradeConfig): Promise<GPTDegradeConfig> {
  const { data } = await apiClient.put<GPTDegradeConfig>('/admin/gpt-degrade/config', config)
  return data
}

export async function runNow(groupId?: number): Promise<GPTDegradeRunResponse> {
  const { data } = await apiClient.post<GPTDegradeRunResponse>(
    '/admin/gpt-degrade/run',
    groupId && groupId > 0 ? { group_id: groupId } : {},
    { timeout: 260000 }
  )
  return data
}

export const gptDegradeAPI = {
  getOverview,
  updateConfig,
  runNow,
}

export default gptDegradeAPI
