<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Copy, CircleAlert } from '@lucide/vue'
import { useCopyFeedback } from './useCopyFeedback'
const { locale } = useI18n()
const en = computed(() => String(locale.value).startsWith('en'))
const props = defineProps<{ value: string; label: string; compact?: boolean }>()
const { state, copy } = useCopyFeedback(() => props.value)
const action = computed(() => en.value ? `Copy ${props.label === '本页' ? 'page' : props.label}` : `复制${props.label}`)
const idle = computed(() => en.value ? 'Copy' : props.label === '本页' ? '复制本页' : '复制')
const feedback = computed(() => {
  if (state.value === 'done') return en.value ? 'Copied' : '已复制'
  if (state.value === 'failed') return en.value ? 'Copy manually' : '请手动复制'
  return ''
})
</script>
<template>
  <button class="public-copy" type="button" :aria-label="action" :title="feedback || action"
    :data-state="state" :aria-busy="state === 'pending'" @click="copy">
    <Check v-if="state === 'done'" :size="15" />
    <CircleAlert v-else-if="state === 'failed'" :size="15" />
    <Copy v-else :size="15" />
    <span v-if="!compact" class="copy-label" :data-reserve="en ? 'Copied' : idle" aria-hidden="true">{{ state === 'done' ? feedback : idle }}</span>
    <span aria-live="polite" :class="state === 'failed' ? 'copy-help' : 'sr-only'">{{ feedback }}</span>
  </button>
</template>
<style scoped>
.public-copy {position:relative;user-select:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;min-width:34px;padding:0 6px;flex:none;white-space:nowrap;color:var(--sh-muted,var(--site-muted));font-size:13px;cursor:pointer;border-radius:6px}
.public-copy:hover {background:color-mix(in srgb,currentColor 6%,transparent);color:var(--sh-accent,var(--site-red))}
.copy-label {display:grid;place-items:center;min-width:3em}
.copy-label:after {content:attr(data-reserve);height:0;visibility:hidden;overflow:hidden}
.public-copy[data-state=done] {color:var(--site-red);background:color-mix(in srgb,currentColor 9%,transparent)}
.public-copy[data-state=pending] {cursor:progress;opacity:.65}
.copy-help {position:absolute;z-index:1;right:0;top:50%;transform:translateY(-50%);padding:5px 9px;border-radius:6px;background:var(--site-ink);color:var(--site-paper);pointer-events:none;font:13px/1.5 system-ui,sans-serif}
</style>
