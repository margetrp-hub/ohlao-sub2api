<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AdminGroup } from '@/types'
import type { GroupUsage } from './useGroupUsageSummary'

const props = defineProps<{ group: AdminGroup; usage?: GroupUsage; billing?: boolean }>()
const { t } = useI18n()
const periods = [['today_cost', 'usageToday'], ['yesterday_cost', 'usageYesterday'], ['total_cost', 'usageTotal']] as const
function usd(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value)
    ? '$' + value.toFixed(value >= 1000 ? 0 : value >= 100 ? 1 : 2) : '—'
}
function dailyClass() {
  if (props.usage?.today_cost == null || !props.group.daily_limit_usd) return ''
  const ratio = props.usage.today_cost / props.group.daily_limit_usd
  return ratio >= 1 ? 'text-red-600 dark:text-red-400' : ratio >= .8 ? 'text-amber-600 dark:text-amber-400' : ''
}
</script>

<template>
  <div v-if="billing" class="space-y-1">
    <span class="inline-block rounded-full px-2 py-0.5 text-xs font-medium" :class="group.subscription_type === 'subscription'
      ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400'
      : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'">{{ t('admin.groups.subscription.' + (group.subscription_type === 'subscription' ? 'subscription' : 'standard')) }}</span>
    <div v-if="group.subscription_type === 'subscription'" class="space-y-0.5 text-xs text-gray-500 dark:text-gray-400">
      <div v-if="group.daily_limit_usd || group.weekly_limit_usd || group.monthly_limit_usd" class="group-limit-values">
        <span v-if="group.daily_limit_usd"><b :class="dailyClass()">{{ usd(usage?.today_cost) }}</b> / {{ usd(group.daily_limit_usd) }}/{{ t('admin.groups.limitDay') }}</span>
        <span v-if="group.weekly_limit_usd">{{ usd(group.weekly_limit_usd) }}/{{ t('admin.groups.limitWeek') }}</span>
        <span v-if="group.monthly_limit_usd">{{ usd(group.monthly_limit_usd) }}/{{ t('admin.groups.limitMonth') }}</span>
      </div>
      <span v-else>{{ t('admin.groups.subscription.noLimit') }}</span>
      <div>{{ t('admin.groups.usageTotal') }} <b>{{ usd(usage?.total_cost) }}</b></div>
    </div>
  </div>
  <div v-else class="space-y-0.5 text-xs text-gray-500 dark:text-gray-400">
    <div v-for="[field, label] in periods" :key="field">
      {{ t('admin.groups.' + label) }} <b class="ml-1 text-gray-700 dark:text-gray-300">{{ usd(usage?.[field]) }}</b>
    </div>
  </div>
</template>

<style scoped>
b{font-weight:550;font-variant-numeric:tabular-nums}
.group-limit-values{display:flex;flex-wrap:wrap;gap:2px 6px}.group-limit-values>span{white-space:nowrap}.group-limit-values>span+span::before{content:'·';margin-right:6px}
</style>
