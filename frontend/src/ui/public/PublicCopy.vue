<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
const { locale } = useI18n()
const en = computed(() => String(locale.value).startsWith('en'))
import { Check, Copy } from '@lucide/vue'
const props = defineProps<{ value: string; label: string; compact?: boolean }>()
const state = ref<'idle' | 'done' | 'failed'>('idle')
let timer: ReturnType<typeof setTimeout>
async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    state.value = 'done'
  } catch { state.value = 'failed' }
  clearTimeout(timer)
  timer = setTimeout(() => { state.value = 'idle' }, 1800)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>
<template>
  <button class="public-copy" type="button" :aria-label="(en ? 'Copy ' : '复制') + label" :title="(en ? 'Copy ' : '复制') + label" @click="copy">
    <Check v-if="state === 'done'" :size="15" /><Copy v-else :size="15" />
    <span aria-live="polite" :class="{ 'sr-only': compact && state !== 'failed' }">{{ en ? (state === 'done' ? 'Copied' : state === 'failed' ? 'Copy manually' : 'Copy') : state === 'done' ? '已复制' : state === 'failed' ? '请手动复制' : label === '本页' ? '复制本页' : '复制' }}</span>
  </button>
</template>
<style scoped>
.public-copy {display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;min-width:34px;padding:0 6px;flex:none;white-space:nowrap;color:var(--sh-muted,var(--site-muted));font-size:13px;cursor:pointer;border-radius:6px}
.public-copy:hover {background:color-mix(in srgb,currentColor 6%,transparent);color:var(--sh-accent,var(--site-red))}
</style>
