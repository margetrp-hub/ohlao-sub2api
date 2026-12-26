<template>
  <div class="pearl-user-charts">
    <div class="charts-toolbar">
      <div class="charts-heading">
        <h3>{{ isZh ? '用量趋势与模型分布' : 'Usage Trends & Model Mix' }}</h3>
        <span class="charts-period">{{ startDate }} — {{ endDate }}</span>
      </div>
      <div class="charts-controls">
        <DateRangePicker :start-date="startDate" :end-date="endDate" :preset="preset" @update:startDate="$emit('update:startDate', $event)" @update:endDate="$emit('update:endDate', $event)" @update:preset="$emit('update:preset', $event)" @change="$emit('dateRangeChange', $event)" />
        <div class="charts-actions"><div class="granularity"><Select :model-value="granularity" :options="[{ value: 'day', label: t('dashboard.day') }, { value: 'hour', label: t('dashboard.hour') }]" @update:model-value="$emit('update:granularity', $event)" @change="$emit('granularityChange')" /></div><button type="button" class="refresh-button" :aria-label="t('common.refresh')" :disabled="loading" @click="$emit('refresh')"><RotateCw :size="15" :class="{ spinning: loading }" /></button></div>
      </div>
    </div>
    <PearlUsageCharts :trend-data="trend" :model-stats="models" :group-stats="[]" :endpoint-stats="[]" :distribution-kinds="['model']" :loading="loading" :model-loading="loading" :error="error" :model-error="error" :show-costs="!authStore.isSimpleMode" :start-date="startDate" :end-date="endDate" @retry="$emit('refresh')" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RotateCw } from '@lucide/vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import Select from '@/components/common/Select.vue'
import PearlUsageCharts from '@/ui/pearl/components/usage/PearlUsageCharts.vue'
import { useAuthStore } from '@/stores/auth'
import type { TrendDataPoint, ModelStat } from '@/types'

defineProps<{ loading: boolean; error?: boolean; startDate: string; endDate: string; preset?: string | null; granularity: string; trend: TrendDataPoint[]; models: ModelStat[] }>()
defineEmits(['update:startDate', 'update:endDate', 'update:preset', 'update:granularity', 'dateRangeChange', 'granularityChange', 'refresh'])
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const authStore = useAuthStore()
</script>

<style scoped>
.pearl-user-charts { display:grid; gap:0; min-width:0; padding:0; border:1px solid var(--border); border-radius:var(--radius-panel,14px); background:var(--surface); box-shadow:var(--panel-shadow); overflow:clip; container:pearl-usage / inline-size; }
.charts-toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px 14px; padding:14px 20px; border-bottom:1px solid var(--pearl-divider,var(--border)); }
.charts-heading { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 10px; min-width:0; }
.charts-heading h3 { margin:0; font-size:15px; font-weight:600; letter-spacing:-.015em; color:var(--text); }
.charts-period { font-size:11.5px; color:var(--muted); font-family:var(--font-mono,monospace); font-variant-numeric:tabular-nums; }
.charts-controls { display:flex; flex-wrap:wrap; align-items:center; justify-content:flex-end; gap:9px; min-width:0; }
.charts-controls>:first-child { width:fit-content; max-width:min(260px,100%); }
.charts-actions { display:flex; align-items:center; gap:9px; white-space:nowrap; }
.granularity { width:104px; flex-shrink:0; }
.refresh-button { width:33px; height:33px; display:grid; place-items:center; border:1px solid var(--border); border-radius:var(--radius-control,8px); color:var(--muted); background:var(--surface); }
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
