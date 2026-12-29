<script setup lang="ts">
import { useSlots } from 'vue'
import { Activity, CircleCheck, Layers3, Pause, ShieldCheck, TriangleAlert, Users, Wallet } from '@lucide/vue'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'

export type ResourceMetric = { label: string; value: string | number; icon: 'active' | 'paused' | 'error' | 'platform' | 'users' | 'wallet' | 'shield'; tone?: 'success' | 'warning' | 'muted' }
const props = defineProps<{ title: string; total: number; pageCount: number; loading: boolean; metrics: ResourceMetric[]; kind?: string }>()
const slots = useSlots()
const icons = { active: CircleCheck, paused: Pause, error: TriangleAlert, platform: Layers3, users: Users, wallet: Wallet, shield: ShieldCheck }
const { isDocked, actionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: props.title,
  count: props.total,
  hasActions: Boolean(slots.actions),
}))
</script>

<template>
  <section class="resource-workspace" :data-resource="kind">
    <header v-show="!isDocked" class="resource-heading">
      <div v-if="!isDocked" class="resource-title"><h1>{{ title }}</h1><span>{{ total.toLocaleString() }}</span></div>
      <div v-if="$slots.actions" class="resource-actions">
        <Teleport :to="actionsTarget || 'body'" :disabled="!isDocked">
          <slot name="actions" />
        </Teleport>
      </div>
    </header>
    <div class="resource-control-surface" :class="{ 'resource-control-compact': ['users', 'channels', 'groups', 'proxies'].includes(kind || ''), 'resource-control-accounts': kind === 'accounts' }">
      <div class="resource-summary" :aria-busy="loading">
        <div class="resource-summary-scope"><Activity :size="15" /><span>本页 <strong>{{ pageCount }}</strong></span></div>
        <div v-for="metric in metrics" :key="metric.label" class="resource-metric" :data-tone="metric.tone || 'muted'"><component :is="icons[metric.icon]" :size="15" /><span>{{ metric.label }}</span><strong>{{ loading && !pageCount ? '—' : metric.value }}</strong></div>
      </div>
      <div class="resource-filters"><slot name="filters" /></div>
    </div>
    <div class="resource-data-surface"><slot name="table" /><footer v-if="$slots.pagination" class="resource-pagination"><slot name="pagination" /></footer></div>
  </section>
</template>

<style scoped>
.resource-workspace{container:resources / inline-size;min-width:0;color:var(--text)}.resource-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:var(--section-gap,14px)}.resource-title{display:flex;align-items:center;gap:9px;min-width:0}.resource-title h1{margin:0;font-family:var(--font-display);font-size:21px;font-weight:600;letter-spacing:-.03em;white-space:nowrap}.resource-title>span{padding:2px 8px;border:1px solid var(--border);border-radius:999px;background:var(--surface-soft);font-family:var(--font-mono);font-size:11.5px;font-weight:500;color:var(--muted);font-variant-numeric:tabular-nums}.resource-actions{display:flex;justify-content:flex-end;align-items:center;gap:8px;min-width:0;flex:none}.resource-control-surface{position:relative;z-index:10;margin-bottom:var(--section-gap,14px);border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow)}.resource-summary{display:flex;align-items:center;gap:16px;min-height:44px;padding:10px 20px;border-bottom:1px solid var(--pearl-divider,var(--border))}.resource-summary-scope,.resource-metric{display:flex;align-items:center;gap:7px;font-size:12px;white-space:nowrap;color:var(--muted)}.resource-summary-scope{padding-right:16px;border-right:1px solid var(--pearl-divider,var(--border))}.resource-summary strong{font-family:var(--font-display);font-size:14.5px;font-variant-numeric:tabular-nums;font-weight:580;color:var(--text)}.resource-metric strong{margin-left:1px}.resource-metric[data-tone=success]>svg{color:#5a9c88}.resource-metric[data-tone=warning]>svg{color:#b38a4d}.resource-filters{padding:11px 20px}.resource-data-surface{min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);overflow:clip}.resource-data-surface :deep(.table-wrapper){max-width:100%;overscroll-behavior-x:contain}.resource-data-surface :deep(table){width:100%;font-variant-numeric:tabular-nums}.resource-data-surface :deep(th){padding:10px 12px;font-size:12px;font-weight:500;line-height:1.45;letter-spacing:.015em;text-transform:none;color:var(--muted);border-color:var(--pearl-divider,var(--border));background:transparent}.resource-data-surface :deep(td){padding:10px 12px;font-size:13px;line-height:1.5;border-color:var(--pearl-divider,var(--border));vertical-align:middle}.resource-data-surface :deep(tbody){background:var(--surface)}.resource-data-surface :deep(.text-sm){font-size:13px}.resource-data-surface :deep(.text-xs){font-size:11.5px}.resource-data-surface :deep(.badge){border-radius:var(--ui-badge-radius,7px);min-height:24px;font-size:12px;font-weight:500;line-height:1.25;padding:2px 9px}.resource-pagination{padding:10px 20px;border-top:1px solid var(--pearl-divider,var(--border))}.resource-pagination:empty{display:none}.resource-workspace :deep(.btn){min-height:32px;padding:6px 10px;font-size:12px;white-space:nowrap;border-radius:var(--radius-control,10px)}.resource-filters :deep(input:not([type=checkbox])){min-height:34px;height:34px;font-size:12px}.resource-filters :deep([role=combobox]){min-height:34px;font-size:12px}.resource-filters :deep(.input){min-height:34px;padding-block:6px;border-radius:var(--radius-control,10px)}.resource-filters :deep(.relative>button){font-size:12px}.resource-data-surface :deep(.data-table-mobile){padding:0 14px}.resource-data-surface :deep(.data-table-mobile-card){margin-top:0;border:0;border-bottom:1px solid var(--pearl-divider,var(--border));border-radius:0;background:transparent;padding:12px 0}.resource-data-surface :deep(.data-table-mobile-label){font-size:12px;letter-spacing:0;text-transform:none;white-space:nowrap}.resource-data-surface :deep(.data-table-mobile-card:last-child){border-bottom:0}.resource-data-surface :deep(.data-table-mobile-actions button){min-height:36px;min-width:36px}.resource-data-surface :deep(.data-table-mobile-empty){padding-block:32px}.resource-data-surface :deep(.resource-identity){display:flex;align-items:center;gap:10px;max-width:270px;min-width:0}.resource-data-surface :deep(.resource-identity-mark){display:grid;place-items:center;flex:none;width:30px;height:30px;border:1px solid var(--ui-btn-border,var(--border));border-radius:8px;background:var(--ui-btn-bg,var(--surface));box-shadow:var(--ui-btn-shadow,none);color:var(--accent)}.resource-data-surface :deep(.resource-identity-copy){display:grid;gap:2px;min-width:0}.resource-data-surface :deep(.resource-identity-name){font-size:13px;font-weight:560;overflow-wrap:anywhere;color:var(--text)}.resource-data-surface :deep(.resource-identity-subtitle){font-size:11.5px;line-height:1.4;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px}.resource-data-surface :deep(.resource-number){font-family:var(--font-display);font-size:14.5px;font-weight:560;font-variant-numeric:tabular-nums;color:var(--text)}
@container resources (max-width:950px){.resource-summary{gap:13px}.resource-summary-scope{padding-right:13px}.resource-metric{gap:5px}.resource-heading{align-items:flex-start}.resource-actions{flex:0 1 auto}}@container resources (max-width:680px){.resource-heading{flex-direction:column;align-items:stretch;gap:12px}.resource-actions{justify-content:flex-start}.resource-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 20px}.resource-summary-scope{border-right:0;padding-right:0}.resource-metric{justify-content:flex-start}.resource-metric strong{margin-left:auto}.resource-filters{padding:12px}.resource-title h1{font-size:20px}.resource-data-surface :deep(td),.resource-data-surface :deep(th){padding-inline:11px}}@container resources (max-width:380px){.resource-summary{gap:10px;padding:12px}.resource-metric{font-size:12px}.resource-metric strong{font-size:12.5px}.resource-actions :deep(.btn){padding-inline:8px}}
/* Filters share one row with the page summary when the container can fit both. */
@container resources (max-width:380px){
  .resource-actions :deep(.admin-groups-actions){gap:4px;max-width:100%}
  .resource-actions :deep(.admin-groups-column-settings svg){margin-right:0}
}
.resource-control-compact{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:16px;padding:11px 20px}
.resource-control-compact .resource-filters{grid-area:1/1;min-width:0;padding:0}
.resource-control-compact .resource-summary{grid-area:1/2;display:flex;justify-content:flex-end;align-items:center;gap:14px;min-width:0;min-height:36px;padding:0;border:0}
.resource-control-compact .resource-summary-scope{padding-right:12px}
.resource-control-compact :is(.resource-metric,.resource-summary-scope)>svg{flex:none}
.resource-workspace[data-resource=groups] .resource-filters :deep(.resource-group-filters){display:grid;grid-template-columns:minmax(130px,1.4fr) repeat(3,minmax(100px,1fr));gap:8px}
.resource-workspace[data-resource=groups] .resource-filters :deep(.resource-group-filters>*){width:100%;min-width:0;max-width:none}
@container resources (min-width:901px) and (max-width:1180px){
  .resource-workspace[data-resource=groups] .resource-control-compact,.resource-workspace[data-resource=account-health] .resource-control-compact{grid-template-columns:minmax(0,1fr);row-gap:10px}
  .resource-workspace[data-resource=groups] .resource-control-compact .resource-summary,.resource-workspace[data-resource=account-health] .resource-control-compact .resource-summary{grid-area:2/1;justify-content:flex-start;border-top:1px solid var(--border);padding-top:10px}
}
@container resources (max-width:900px){
  .resource-control-compact{grid-template-columns:minmax(0,1fr);row-gap:10px}
  .resource-control-compact .resource-summary{grid-area:2/1;justify-content:flex-start;min-height:0;padding-top:10px;border-top:1px solid var(--border)}
}
@container resources (max-width:680px){
  .resource-workspace[data-resource=groups] .resource-filters :deep(.resource-group-filters){grid-template-columns:repeat(2,minmax(0,1fr))}
  .resource-control-compact{padding:12px}
  .resource-control-compact .resource-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}
  .resource-control-compact .resource-summary-scope{padding-right:0;border-right:0}
  .resource-control-compact .resource-metric{min-width:0;flex-wrap:wrap;gap:6px;white-space:normal}
  .resource-control-compact .resource-metric>span{min-width:0;overflow-wrap:anywhere}
  .resource-control-compact .resource-metric strong{max-width:100%;margin-left:auto;overflow-wrap:anywhere}
}
/* Account statistics lead the same toolbar as the available filters. */
.resource-control-accounts{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:14px;padding:11px 20px}
.resource-control-accounts .resource-summary{display:flex;align-items:center;gap:14px;min-width:0;min-height:36px;padding:0;border:0}
.resource-control-accounts .resource-summary-scope{padding-right:12px}
.resource-control-accounts .resource-filters{min-width:0;padding:0}
.resource-control-accounts :is(.resource-metric,.resource-summary-scope)>svg{flex:none}
@container resources (max-width:1000px){
  .resource-control-accounts{grid-template-columns:minmax(0,1fr);gap:12px}
  .resource-control-accounts .resource-summary{min-height:0;gap:16px}
}
@container resources (max-width:680px){
  .resource-control-accounts{padding:12px}
  .resource-control-accounts .resource-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}
  .resource-control-accounts .resource-summary-scope{padding-right:0;border-right:0}
  .resource-control-accounts .resource-metric{min-width:0;gap:6px}
  .resource-control-accounts .resource-metric strong{margin-left:auto}
}
</style>
