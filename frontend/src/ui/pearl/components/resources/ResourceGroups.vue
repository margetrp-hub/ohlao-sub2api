<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRightLeft, X } from '@lucide/vue'
import { PopoverClose, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import PearlGroupBadge from '../keys/PearlGroupBadge.vue'
import type { AdminGroup } from '@/types'
const props = withDefaults(defineProps<{ groups?: AdminGroup[] | null; maxDisplay?: number; label?: string; actionable?: boolean; singleLine?: boolean; stacked?: boolean }>(), { maxDisplay: 2 })
const emit = defineEmits<{ select: [group: AdminGroup] }>()
const open = ref(false)
const selecting = ref(false)
function selectGroup(group: AdminGroup) { selecting.value = true; open.value = false; emit('select', group) }
const visible = computed(() => (props.groups || []).slice(0, props.maxDisplay))
const hiddenCount = computed(() => Math.max(0, (props.groups?.length || 0) - props.maxDisplay))
</script>
<template>
  <div v-if="groups?.length" class="resource-groups" :class="{ 'resource-groups-single-line': singleLine && !stacked, 'resource-groups-stacked': stacked }">
    <span v-if="label" class="resource-groups-label">{{ label }}</span>
    <template v-for="group in visible" :key="group.id">
      <button v-if="actionable" type="button" class="resource-group-action" :title="`替换分组：${group.name}`" @click="selectGroup(group)"><PearlGroupBadge :group-id="group.id" :name="group.name" :platform="group.platform" /><ArrowRightLeft :size="11" /></button>
      <PearlGroupBadge v-else :group-id="group.id" :name="group.name" :platform="group.platform" />
    </template>
    <PopoverRoot v-if="hiddenCount" v-model:open="open" @update:open="value => { if (value) selecting = false }">
      <PopoverTrigger class="resource-group-more" :aria-label="`查看全部 ${groups.length} 个分组`">+{{ hiddenCount }}</PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="resource-groups-popover pearl-ui" :side-offset="7" :collision-padding="12" align="start" @close-auto-focus="event => { if (selecting) event.preventDefault() }">
          <header><span>{{ label || '分组' }} · {{ groups.length }}</span><PopoverClose aria-label="关闭分组列表"><X :size="14" /></PopoverClose></header>
          <div v-for="group in groups" :key="group.id">
            <button v-if="actionable" type="button" class="resource-group-action" @click="selectGroup(group)"><PearlGroupBadge :group-id="group.id" :name="group.name" :platform="group.platform" /><ArrowRightLeft :size="12" /></button>
            <PearlGroupBadge v-else :group-id="group.id" :name="group.name" :platform="group.platform" />
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div><span v-else class="resource-groups-empty">—</span>
</template>
<style>
.resource-groups-popover{z-index:100000030;min-width:220px;max-width:min(340px,calc(100vw - 24px));max-height:var(--reka-popover-content-available-height);overflow:auto;padding:12px;border:1px solid var(--border,#dde3e6);border-radius:10px;background:var(--surface,#fff);color:var(--text,#34434a);box-shadow:0 12px 40px #192a3520}
.dark .resource-groups-popover{background:var(--surface,#20282d);border-color:var(--border,#38444b);color:var(--text,#dbe5e8)}
</style>
<style scoped>
.resource-groups.resource-groups-stacked{flex-direction:column;align-items:flex-start;flex-wrap:nowrap;gap:5px;width:max-content;max-width:180px}
.resource-groups-stacked>.pearl-group-badge,.resource-groups-stacked>.resource-group-action{max-width:100%;flex:none}
.resource-groups.resource-groups-single-line{flex-wrap:nowrap;max-width:none;width:100%}
.resource-groups-single-line>.pearl-group-badge,.resource-groups-single-line>.resource-group-action{flex:0 1 auto;min-width:0;max-width:150px}
.resource-groups-single-line>.resource-group-more{flex:none;white-space:nowrap}
.resource-groups-single-line>.resource-groups-label{flex:none;width:auto}
</style>
<style scoped>.resource-groups{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;max-width:250px}.resource-groups-label{width:100%;font-size:12px;color:var(--muted)}.resource-group-more{padding:4px 6px;border:1px solid var(--border);border-radius:5px;color:var(--muted);background:var(--surface-soft);font-size:12px}.resource-group-action{display:inline-flex;align-items:center;gap:5px;min-width:0;max-width:100%;border-radius:5px;color:var(--muted)}.resource-group-action>.pearl-group-badge{max-width:calc(100% - 18px)}.resource-groups-popover header{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-bottom:12px;font-size:12.5px;color:var(--muted)}.resource-groups-popover>div+div{margin-top:7px}.resource-groups-empty{font-size:12.5px;color:var(--muted)}</style>
