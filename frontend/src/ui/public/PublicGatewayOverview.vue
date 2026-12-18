<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowUpRight, Layers3, Route, ReceiptText } from '@lucide/vue'
import { getPublicTelemetryStreamUrl } from '@/api/publicTelemetry'
import { usePublicTelemetryHealth } from '@/composables/usePublicTelemetryHealth'

const props = defineProps<{ zh: boolean }>()
const { overview } = usePublicTelemetryHealth()
const delta = ref({ tokens: 0, requests: 0 })
watch(overview, () => { delta.value = { tokens: 0, requests: 0 } })
let stream: EventSource | undefined
function connect() {
  stream?.close()
  if (document.hidden || !window.EventSource) return
  stream = new EventSource(getPublicTelemetryStreamUrl())
  stream.addEventListener('token_tick', event => {
    try {
      const count = JSON.parse(event.data).total_tokens
      if (Number.isFinite(count) && count >= 0) {
        delta.value.tokens += count
        delta.value.requests++
      }
    } catch { /* A malformed tick is superseded by the next overview. */ }
  })
}
onMounted(() => {
  connect()
  document.addEventListener('visibilitychange', connect)
})
onBeforeUnmount(() => {
  stream?.close()
  document.removeEventListener('visibilitychange', connect)
})
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })
const metrics = computed(() => {
  const data = overview.value
  const match = data?.verification?.overall?.model_match_rate
  return [
    [props.zh ? '累计服务 Tokens' : 'Tokens served', data ? compact.format(data.cumulative.total_tokens + delta.value.tokens) : '—'],
    [props.zh ? '累计服务请求' : 'Requests served', data ? compact.format(data.cumulative.total_requests + delta.value.requests) : '—'],
    [props.zh ? '模型匹配率' : 'Model match rate', match != null ? `${match.toFixed(2)}%` : '—'],
    [props.zh ? '活跃通道池' : 'Active pools', data ? String(data.active_pool_count) : '—'],
  ]
})
const features = computed(() => [
  { icon: Layers3, to: '/catalog', title: props.zh ? '模型与价格' : 'Models & pricing' },
  { icon: Route, to: '/monitor', title: props.zh ? '渠道状态' : 'Channel status' },
  { icon: ReceiptText, to: '/usage', title: props.zh ? '使用记录' : 'Usage history' },
])
</script>
<template>
  <section id="features" class="gateway-overview">
    <div>
      <p class="sh-kicker">{{ zh ? '网关能力' : 'Gateway' }}</p>
      <h2>{{ zh ? '每一次调用，' : 'Every request.' }}<br>{{ zh ? '都能查清楚。' : 'In full view.' }}</h2>
    </div>
    <div class="gateway-links">
      <RouterLink v-for="feature in features" :key="feature.to" :to="feature.to">
        <component :is="feature.icon" :size="24" /><h3>{{ feature.title }}</h3><ArrowUpRight :size="18" />
      </RouterLink>
    </div>
    <RouterLink class="gateway-counts" to="/monitor"><span v-for="[label, value] in metrics" :key="label"><strong>{{ value }}</strong>{{ label }}</span></RouterLink>
  </section>
</template>
