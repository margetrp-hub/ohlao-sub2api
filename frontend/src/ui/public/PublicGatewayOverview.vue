<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, Layers3, Route, ReceiptText } from '@lucide/vue'
import { usePublicTelemetryHealth } from '@/composables/usePublicTelemetryHealth'

const props = defineProps<{ zh: boolean }>()
const { overview } = usePublicTelemetryHealth()
const metrics = computed(() => {
  const data = overview.value
  const report = data?.verification?.overall
  const percent = (value?: number) => value == null ? '—' : `${value.toFixed(1)}%`
  return [
    [props.zh ? '请求成功率' : 'Success rate', percent(data?.success_rate)],
    [props.zh ? '平均首字延迟' : 'First token', report?.avg_ttft_ms ? `${(report.avg_ttft_ms / 1000).toFixed(2)}s` : '—'],
    [props.zh ? '模型匹配率' : 'Model match rate', percent(report?.model_match_rate)],
    [props.zh ? '平均生成速度' : 'Generation speed', report?.avg_tps ? `${report.avg_tps.toFixed(1)} t/s` : '—'],
  ]
})
const features = computed(() => [
  { icon: Layers3, to: '/catalog', title: props.zh ? '调用前，看模型报价' : 'Compare prices', text: props.zh ? '同一个模型，按分组对比输入、输出和缓存价格。' : 'Compare models, groups and prices for your project.' },
  { icon: Route, to: '/monitor', title: props.zh ? '等待时，看通道状态' : 'Check channel health', text: props.zh ? '从首字延迟到输出速度，看看时间花在哪里。' : 'Inspect channel health, first-token latency and output speed.' },
  { icon: ReceiptText, to: '/usage', title: props.zh ? '收到回复，核对账单' : 'Review each charge', text: props.zh ? '按请求核对输入、输出、缓存用量和实际扣费。' : 'Review input, output, cache usage and charges per request.' },
])
</script>
<template>
  <section id="features" class="gateway-overview">
    <div>
      <p class="sh-kicker"><span class="chapter-no" aria-hidden="true">04</span>{{ zh ? '网关运行与用量' : 'Gateway' }}</p>
      <h2>{{ zh ? '回复有多快？' : 'How fast?' }}<br>{{ zh ? '一次花多少？' : 'At what cost?' }}</h2>
    </div>
    <div class="gateway-links">
      <RouterLink v-for="feature in features" :key="feature.to" :to="feature.to">
        <component :is="feature.icon" :size="24" /><div><h3>{{ feature.title }}</h3><p>{{ feature.text }}</p></div><ArrowUpRight :size="18" />
      </RouterLink>
    </div>
    <RouterLink class="gateway-counts" to="/monitor"><span v-for="[label, value] in metrics" :key="label"><strong>{{ value }}</strong>{{ label }}</span></RouterLink>
  </section>
</template>
