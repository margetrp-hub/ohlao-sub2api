<script setup lang="ts">
import { computed } from 'vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { platformMeta } from '../../lib/platforms'
const props = defineProps<{ platform?: string | null; label?: string }>()
const meta = computed(() => platformMeta(props.platform))
</script>
<template><span class="resource-platform-badge" :style="{ '--platform-color': meta.color }"><PlatformIcon :platform="meta.iconPlatform" size="sm" aria-hidden="true" /><span>{{ label || meta.label }}</span></span></template>
<style scoped>.resource-platform-badge{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:4px 7px;border:1px solid color-mix(in srgb,var(--platform-color) 24%,var(--border));border-radius:6px;background:color-mix(in srgb,var(--platform-color) 7%,var(--surface));font-size:12px;font-weight:500;color:var(--text);white-space:nowrap}.resource-platform-badge>svg{color:var(--platform-color)}.resource-platform-badge>span{min-width:0;overflow:hidden;text-overflow:ellipsis}</style>
