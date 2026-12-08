<script setup lang="ts">
import { computed } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { groupColorStyle, platformMeta } from '../../lib/platforms'

const props = defineProps<{
  groupId?: number | string | null
  name?: string | null
  platform?: string | null
  rate?: number | null
  userRate?: number | null
  isSelfOperated?: boolean
  selfOperatedFundingMode?: string | null
}>()
const platform = computed(() => platformMeta(props.platform))
const effectiveRate = computed(() => props.userRate ?? props.rate)
const selfOperatedTag = computed(() => {
  if (!props.isSelfOperated) return ''
  return props.selfOperatedFundingMode === 'bonus_only' ? '赠金自营' : '自营'
})
const hasCustomRate = computed(
  () =>
    props.userRate != null &&
    props.rate != null &&
    Number.isFinite(props.userRate) &&
    Number.isFinite(props.rate) &&
    Math.abs(props.userRate - props.rate) > 1e-9
)
</script>

<template>
  <span class="pearl-group-badge" :class="{ unassigned: !name }" :style="groupColorStyle(groupId, name)" :title="name ? `${platform.label} · ${name}` : '未分组'">
    <PlatformIcon v-if="platform.key !== 'unknown'" :platform="platform.iconPlatform" size="sm" aria-hidden="true" />
    <span>{{ name || '未分组' }}</span>
    <small v-if="selfOperatedTag" class="pearl-group-rate">{{ selfOperatedTag }}</small>
    <small v-if="effectiveRate != null && Number.isFinite(effectiveRate)" class="pearl-group-rate"><s v-if="hasCustomRate">{{ rate }}×</s>{{ effectiveRate }}×</small>
  </span>
</template>

<style scoped>
.pearl-group-badge{--group-badge-color:var(--group-color);--group-badge-tint:var(--group-tint);--group-badge-border:var(--group-border);display:inline-flex;align-items:center;flex-wrap:nowrap;gap:6px;min-width:0;max-width:100%;padding:4px 8px;border:1px solid var(--group-badge-border);border-radius:6px;background:var(--group-badge-tint);color:var(--group-badge-color);font-size:11.5px;font-weight:550;line-height:1.4;white-space:nowrap;vertical-align:middle}
.pearl-group-badge>span{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pearl-group-badge>svg{flex:none}.pearl-group-rate{display:inline-flex;align-items:center;gap:4px;flex:none;border-left:1px solid var(--group-badge-border);padding-left:6px;font-family:var(--font-mono,monospace);font-size:10.5px;line-height:1.4;white-space:nowrap;font-variant-numeric:tabular-nums}.pearl-group-rate s{opacity:.7;font-size:9.5px}
.dark .pearl-group-badge{--group-badge-color:var(--group-dark-color);--group-badge-tint:var(--group-dark-tint);--group-badge-border:var(--group-dark-border)}
.pearl-group-badge.unassigned{--group-badge-color:var(--muted,#77848c);--group-badge-tint:var(--surface-soft,transparent);--group-badge-border:var(--border,#dce1e4)}
</style>
