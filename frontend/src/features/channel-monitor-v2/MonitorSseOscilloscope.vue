<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPublicTelemetryStreamUrl } from '@/api/publicTelemetry'

const { locale } = useI18n()
const zh = computed(() => String(locale.value || 'zh').startsWith('zh'))
const paused = ref(false)
const connected = ref(false)
const samples = ref<string[]>([])
const last = computed(() => samples.value.at(-1))
const label = computed(() => {
  if (paused.value) return zh.value ? '已暂停' : 'Paused'
  if (!connected.value) return zh.value ? '连接中' : 'Connecting'
  if (last.value === 'healthy') return zh.value ? '平稳' : 'Stable'
  if (last.value === 'outage') return zh.value ? '异常' : 'Disruption'
  return zh.value ? '波动' : 'Degraded'
})
let source: EventSource | undefined
function disconnect() {
  source?.close()
  source = undefined
  connected.value = false
}
function connect() {
  disconnect()
  if (document.hidden || paused.value || !window.EventSource) return
  const stream = new EventSource(getPublicTelemetryStreamUrl())
  source = stream
  stream.onerror = () => { connected.value = false }
  stream.addEventListener('health', event => {
    if (source !== stream) return
    try {
      const state = JSON.parse(event.data).state
      if (!['healthy', 'degraded', 'outage'].includes(state)) return
      connected.value = true
      samples.value = [...samples.value.slice(-39), state]
    } catch { /* Wait for the next aggregate update. */ }
  })
}
onMounted(() => {
  connect()
  document.addEventListener('visibilitychange', connect)
})
onBeforeUnmount(() => {
  disconnect()
  document.removeEventListener('visibilitychange', connect)
})
</script>

<template>
  <section class="sse-oscilloscope-panel">
    <div class="sse-meta">
      <h3>{{ zh ? '网关状态' : 'Gateway health' }}</h3>
      <span class="live-label" :data-state="connected ? last : undefined">SSE · {{ label }}</span>
    </div>
    <div class="pulse" aria-hidden="true">
      <i v-for="index in 40" :key="index" :data-state="samples.at(index - 41)" />
    </div>
    <button type="button" class="btn btn-secondary btn-xs" @click="paused = !paused; connect()">
      {{ paused ? (zh ? '继续' : 'Resume') : (zh ? '暂停' : 'Pause') }}
    </button>
  </section>
</template>

<style scoped>
.sse-oscilloscope-panel { display:flex; flex-direction:row; align-items:center; flex-wrap:wrap; gap:14px; padding:11px 18px; border-radius:var(--radius-panel,14px); border:1px solid var(--border); background:var(--surface); box-shadow:var(--panel-shadow); }
.sse-meta { display:inline-flex; align-items:center; gap:10px; flex-shrink:0; }
h3 { margin:0; font:600 13.5px var(--font-display); color:var(--text); }
.live-label { font:12px var(--font-mono); color:var(--muted); white-space:nowrap; }
.pulse { flex:1; display:flex; gap:3px; align-items:center; min-width:120px; height:22px; }
i { flex:1; height:2px; border-radius:3px; background:var(--border); transition:height .35s ease; }
[data-state=healthy] { color:#16a34a; }
[data-state=degraded] { color:#d97706; }
[data-state=outage] { color:#dc2626; }
i[data-state] { background:currentColor; height:16px; }
i[data-state=degraded] { height:10px; }
i[data-state=outage] { height:6px; }
@media (max-width:520px) { .pulse { order:1; flex-basis:100%; } button { margin-left:auto; } }
@media (prefers-reduced-motion:reduce) { i { transition:none; } }
</style>
