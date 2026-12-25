<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserDashboardStats } from '@/api/usage'
import type { PlatformQuotaItem } from '@/types'
import { platformDisplayName } from '@/constants/platformCatalog'
import PearlQuotaMeter from '@/ui/pearl/components/account/PearlQuotaMeter.vue'
import { compactNumber, money } from '@/ui/pearl/components/usage/usageAnalytics'

const props = defineProps<{ stats: UserDashboardStats; platformQuotas: PlatformQuotaItem[] | null; simple: boolean }>()
const { t } = useI18n()
const windows = computed(() => [
  { id: 'daily', label: t('dashboard.platformQuota.dailyLimit') },
  { id: 'weekly', label: t('dashboard.platformQuota.weeklyLimit') },
  { id: 'monthly', label: t('dashboard.platformQuota.monthlyLimit') }
] as const)
const hasLimit = (quota: PlatformQuotaItem) => windows.value.some(window => quota[`${window.id}_limit_usd`] !== null)
const platformLabel = (platform: string) => {
  if (platform === '__other__') return t('dashboard.platformOther')
  if (platform === 'anthropic') return 'Claude'
  return platformDisplayName(platform)
}
const platformCards = computed(() => {
  const usage = new Map((props.stats.by_platform || []).map(item => [item.platform, item]))
  const quotas = new Map((props.platformQuotas || []).map(item => [item.platform as string, item]))
  const keys = new Set([...usage.keys(), ...[...quotas.values()].filter(hasLimit).map(item => item.platform)])
  const result = [...keys].map(platform => ({ platform, total: usage.get(platform)?.total_actual_cost ?? 0, today: usage.get(platform)?.today_actual_cost ?? 0, requests: usage.get(platform)?.total_requests ?? 0, tokens: usage.get(platform)?.total_tokens ?? 0, quota: quotas.get(platform), other: false }))
  const total = Math.max(0, props.stats.total_actual_cost - result.reduce((sum, item) => sum + item.total, 0))
  const today = Math.max(0, props.stats.today_actual_cost - result.reduce((sum, item) => sum + item.today, 0))
  if (total > .0001 || today > .0001) result.push({ platform: '__other__', total, today, requests: 0, tokens: 0, quota: undefined, other: true })
  return result
})
const resetTime = (value?: string | null) => {
  if (!value) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return undefined
  const formatted = date.toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  return t('dashboard.platformQuota.resetsAt', { time: formatted })
}
</script>

<template>
  <div class="pearl-workspace-details">
    <dl class="workspace-token-facts"><div><dt>{{ t('dashboard.todayInputOutput') }}</dt><dd>{{ compactNumber(stats.today_input_tokens) }} / {{ compactNumber(stats.today_output_tokens) }}</dd></div><div><dt>{{ t('dashboard.todayCacheCreateRead') }}</dt><dd>{{ compactNumber(stats.today_cache_creation_tokens) }} / {{ compactNumber(stats.today_cache_read_tokens) }}</dd></div><div><dt>{{ t('dashboard.totalInputOutput') }}</dt><dd>{{ compactNumber(stats.total_input_tokens) }} / {{ compactNumber(stats.total_output_tokens) }}</dd></div><div><dt>{{ t('dashboard.totalCacheCreateRead') }}</dt><dd>{{ compactNumber(stats.total_cache_creation_tokens) }} / {{ compactNumber(stats.total_cache_read_tokens) }}</dd></div><div><dt>{{ t('dashboard.avgResponse') }}</dt><dd>{{ Number.isFinite(stats.average_duration_ms) ? `${(stats.average_duration_ms / 1000).toFixed(2)}s` : '—' }}</dd></div><div v-if="!simple"><dt>{{ t('dashboard.totalActualStandardCost') }}</dt><dd>{{ money(stats.total_actual_cost) }} / {{ money(stats.total_cost) }}</dd></div></dl>
    <section v-if="!simple && platformCards.length" class="workspace-platforms" :aria-label="t('dashboard.platformUsageAndQuotas')"><article v-for="item in platformCards" :key="item.platform"><header><h3>{{ platformLabel(item.platform) }}</h3><strong>{{ money(item.total) }}</strong></header><p><span>{{ t('dashboard.todayCostShort', { amount: money(item.today) }) }}</span><span v-if="!item.other">{{ t('dashboard.requestsCount', { count: compactNumber(item.requests) }) }} · {{ compactNumber(item.tokens) }} Token</span></p><div v-if="item.quota && hasLimit(item.quota)" class="workspace-platform-quotas"><template v-for="window in windows" :key="window.id"><div v-if="item.quota[`${window.id}_limit_usd`] === 0" class="quota-disabled"><span>{{ window.label }}</span><strong>{{ t('dashboard.platformQuota.disabled') }}</strong></div><PearlQuotaMeter v-else-if="item.quota[`${window.id}_limit_usd`] !== null" :label="window.label" :used="item.quota[`${window.id}_usage_usd`]" :limit="item.quota[`${window.id}_limit_usd`]" :reset="resetTime(item.quota[`${window.id}_window_resets_at`])" /></template></div></article></section>
  </div>
</template>

<style scoped>
.pearl-workspace-details{display:grid;gap:20px;min-width:0;color:var(--text)}.workspace-token-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;padding:20px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}.workspace-token-facts>div{min-width:0}.workspace-token-facts dt{font-size:12px;color:var(--muted);margin-bottom:8px}.workspace-token-facts dd{font-size:13px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.workspace-platforms{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:14px}.workspace-platforms article{min-width:0;padding:18px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}.workspace-platforms header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px}.workspace-platforms h3{font-size:13px;font-weight:550}.workspace-platforms header strong{font-size:13px;font-weight:500;font-variant-numeric:tabular-nums}.workspace-platforms article>p{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;font-size:12px;color:var(--muted);margin-top:15px}.workspace-platform-quotas{display:grid;gap:14px;border-top:1px solid var(--border);padding-top:16px;margin-top:16px}.quota-disabled{display:flex;justify-content:space-between;gap:12px;font-size:12.5px;color:var(--muted)}.quota-disabled strong{color:var(--danger,#b94f60);font-weight:450}@media(max-width:900px){.workspace-token-facts{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:500px){.workspace-token-facts{grid-template-columns:1fr}}
</style>
