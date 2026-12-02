<template>
  <div class="usage-stats-grid grid grid-cols-2 gap-4 lg:grid-cols-4">
    <div class="usage-stat-card pearl-kpi-card card p-4">
      <div class="pearl-kpi-head">
        <p class="pearl-kpi-label">{{ t('usage.totalRequests') }}</p>
        <div class="usage-stat-icon usage-stat-icon--requests pearl-kpi-icon pearl-kpi-icon--accent">
          <Icon name="document" size="sm" />
        </div>
      </div>
      <p class="pearl-kpi-value text-xl">{{ stats?.total_requests?.toLocaleString() || '0' }}</p>
      <p class="pearl-kpi-meta">{{ t('usage.inSelectedRange') }}</p>
    </div>
    <div class="usage-stat-card pearl-kpi-card card p-4">
      <div class="pearl-kpi-head">
        <p class="pearl-kpi-label">{{ t('usage.totalTokens') }}</p>
        <div class="usage-stat-icon usage-stat-icon--tokens pearl-kpi-icon pearl-kpi-icon--warning">
          <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" /></svg>
        </div>
      </div>
      <p class="pearl-kpi-value text-xl">{{ formatTokens(stats?.total_tokens || 0) }}</p>
      <p class="pearl-kpi-meta flex flex-wrap items-center gap-x-1">
        <span>{{ t('usage.in') }}: {{ formatTokens(stats?.total_input_tokens || 0) }}</span>
        <span>/</span>
        <span>{{ t('usage.out') }}: {{ formatTokens(stats?.total_output_tokens || 0) }}</span>
        <span>/</span>
        <HelpTooltip width-class="w-56">
          <template #trigger>
            <span class="inline-flex cursor-help items-center gap-0.5">
              <span>{{ cacheLabel() }}: {{ formatTokens(stats?.total_cache_tokens || 0) }}</span>
              <svg
                class="h-3.5 w-3.5 opacity-70"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </span>
          </template>
          <span class="mb-2 block font-medium">{{ cacheDetailLabel() }}</span>
          <span class="flex items-center justify-between gap-3 opacity-80">
            <span>{{ t('usage.cacheCreationTokensLabel') }}</span>
            <span class="tabular-nums">
              {{ formatTokens(stats?.total_cache_creation_tokens || 0) }}
            </span>
          </span>
          <span class="mt-1 flex items-center justify-between gap-3 opacity-80">
            <span>{{ t('usage.cacheReadTokensLabel') }}</span>
            <span class="tabular-nums">
              {{ formatTokens(stats?.total_cache_read_tokens || 0) }}
            </span>
          </span>
        </HelpTooltip>
      </p>
    </div>
    <div class="usage-stat-card pearl-kpi-card card p-4">
      <div class="pearl-kpi-head">
        <p class="pearl-kpi-label">{{ t('usage.totalCost') }}</p>
        <div class="usage-stat-icon usage-stat-icon--cost pearl-kpi-icon pearl-kpi-icon--success">
          <Icon name="dollar" size="sm" />
        </div>
      </div>
      <p class="pearl-kpi-value pearl-kpi-value--success text-xl">
        ${{ (stats?.total_actual_cost || 0).toFixed(4) }}
      </p>
      <p class="pearl-kpi-meta min-w-0">
        <template v-if="showAccountCost && totalAccountCost != null">
          <span class="text-[var(--warning)]">{{ t('usage.accountCost') }} ${{ totalAccountCost.toFixed(4) }}</span>
          <span> · </span>
        </template>
        <span>
          {{ t('usage.standardCost') }}
          <span :class="{ 'line-through': strikeStandardCost }">${{ (stats?.total_cost || 0).toFixed(4) }}</span>
        </span>
      </p>
    </div>
    <div class="usage-stat-card pearl-kpi-card card p-4">
      <div class="pearl-kpi-head">
        <p class="pearl-kpi-label">{{ t('usage.avgDuration') }}</p>
        <div class="usage-stat-icon usage-stat-icon--latency pearl-kpi-icon pearl-kpi-icon--info">
          <Icon name="clock" size="sm" />
        </div>
      </div>
      <p class="pearl-kpi-value text-xl">{{ formatDuration(stats?.average_duration_ms || 0) }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminUsageStatsResponse } from '@/api/admin/usage'
import type { UsageStatsResponse } from '@/types'
import Icon from '@/components/icons/Icon.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'

const props = withDefaults(defineProps<{
  stats: (AdminUsageStatsResponse | UsageStatsResponse) | null
  showAccountCost?: boolean
  strikeStandardCost?: boolean
}>(), {
  showAccountCost: true,
  strikeStandardCost: false,
})

const { t } = useI18n()

const totalAccountCost = computed(() => {
  const stats = props.stats as (AdminUsageStatsResponse & { total_account_cost?: number }) | null
  return stats?.total_account_cost ?? null
})
const showAccountCost = computed(() => props.showAccountCost)
const strikeStandardCost = computed(() => props.strikeStandardCost)

const formatDuration = (ms: number) =>
  ms < 1000 ? `${ms.toFixed(0)}ms` : `${(ms / 1000).toFixed(2)}s`

const formatTokens = (value: number) => {
  if (value >= 1e9) return (value / 1e9).toFixed(2) + 'B'
  if (value >= 1e6) return (value / 1e6).toFixed(2) + 'M'
  if (value >= 1e3) return (value / 1e3).toFixed(2) + 'K'
  return value.toLocaleString()
}

const cacheLabel = () => t('usage.cacheTotal')
const cacheDetailLabel = () => t('usage.cacheBreakdown')
</script>
