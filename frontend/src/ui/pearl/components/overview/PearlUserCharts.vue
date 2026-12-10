<template>
  <div class="pearl-user-charts">
    <div class="charts-toolbar">
      <DateRangePicker :start-date="startDate" :end-date="endDate" :preset="preset" @update:startDate="$emit('update:startDate', $event)" @update:endDate="$emit('update:endDate', $event)" @update:preset="$emit('update:preset', $event)" @change="$emit('dateRangeChange', $event)" />
      <div class="charts-actions"><div class="granularity"><Select :model-value="granularity" :options="[{ value: 'day', label: t('dashboard.day') }, { value: 'hour', label: t('dashboard.hour') }]" @update:model-value="$emit('update:granularity', $event)" @change="$emit('granularityChange')" /></div><button type="button" class="refresh-button" :aria-label="t('common.refresh')" :disabled="loading" @click="$emit('refresh')"><RotateCw :size="15" :class="{ spinning: loading }" /></button></div>
    </div>
    <PearlUsageCharts separate-panels :trend-data="trend" :model-stats="models" :group-stats="[]" :endpoint-stats="[]" :distribution-kinds="['model']" :loading="loading" :model-loading="loading" :error="error" :model-error="error" :show-costs="!authStore.isSimpleMode" :start-date="startDate" :end-date="endDate" @retry="$emit('refresh')" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RotateCw } from '@lucide/vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import Select from '@/components/common/Select.vue'
import PearlUsageCharts from '@/ui/pearl/components/usage/PearlUsageCharts.vue'
import { useAuthStore } from '@/stores/auth'
import type { TrendDataPoint, ModelStat } from '@/types'

defineProps<{ loading: boolean; error?: boolean; startDate: string; endDate: string; preset?: string | null; granularity: string; trend: TrendDataPoint[]; models: ModelStat[] }>()
defineEmits(['update:startDate', 'update:endDate', 'update:preset', 'update:granularity', 'dateRangeChange', 'granularityChange', 'refresh'])
const { t } = useI18n()
const authStore = useAuthStore()
</script>

<style scoped>
.pearl-user-charts { display:grid; gap:12px; min-width:0; padding:14px; border:1px solid var(--border); border-radius:13px; background:var(--surface); box-shadow:inset 0 1px 0 var(--glass-highlight); container:pearl-usage / inline-size; }
.charts-toolbar { display:grid; grid-template-columns:minmax(0,max-content) auto; justify-content:end; gap:9px; align-items:center; }
.charts-toolbar>* { min-width:0; }
.charts-toolbar>:first-child { justify-self:end; width:fit-content; max-width:min(260px,100%); }
.charts-actions { display:flex; align-items:center; gap:9px; white-space:nowrap; }
.granularity { width:104px; flex-shrink:0; }
.refresh-button { width:33px; height:33px; display:grid; place-items:center; border:1px solid var(--border); border-radius:8px; color:var(--muted); background:var(--surface); }
.refresh-button:focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
.refresh-button:disabled { opacity:.5; cursor:wait; }
.spinning { animation:pearl-refresh 1s linear infinite; }
@keyframes pearl-refresh { to { transform:rotate(360deg); } }
/* The compact dashboard charts fit side by side within the main content column. */
@container pearl-usage (min-width:640px) {
  .pearl-user-charts :deep(.pearl-usage-charts) { grid-template-columns:minmax(0,1.35fr) minmax(0,1fr); }
}
@container pearl-usage (max-width:300px) { .charts-toolbar { grid-template-columns:minmax(0,1fr); gap:8px; }.charts-actions { justify-content:flex-end; } }
@media(prefers-reduced-motion:reduce) { .spinning { animation:none; } }
</style>
