<template>
  <section class="pearl-telemetry-panel sse-oscilloscope-panel">
    <header class="sse-panel-header">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="sse-conn-badge" :class="`state-${connectionState}`">
            <i class="sse-conn-dot" aria-hidden="true" />
            {{ connectionLabel }}
          </span>
          <h3 class="sse-panel-title">
            {{ isZh ? '匿名 Token 洪流实时示波器' : 'Live Anonymous Token Stream' }}
          </h3>
          <span class="sse-proto-tag">Native SSE · text/event-stream</span>
        </div>
        <p class="sse-panel-sub">
          {{
            isZh
              ? '直连网关实时事件流（严格脱敏，仅公开模型、吞吐、首字与协议核验状态）'
              : 'Direct server-sent event feed (anonymized model, tokens, TTFT and verification flags only)'
          }}
        </p>
      </div>

      <div class="sse-panel-controls">
        <div class="sse-filter-group" role="group" :aria-label="isZh ? '按厂商筛选' : 'Filter by provider'">
          <button
            v-for="tab in providerTabs"
            :key="tab.value"
            type="button"
            class="sse-filter-pill"
            :class="{ 'is-active': selectedProvider === tab.value }"
            @click="selectedProvider = tab.value"
          >
            {{ tab.label }}
          </button>
        </div>

        <button
          type="button"
          class="sse-action-btn"
          :class="{ 'is-active': showRawFrame }"
          @click="showRawFrame = !showRawFrame"
        >
          {{ isZh ? '原始 SSE 帧' : 'Raw SSE' }}
        </button>

        <button type="button" class="sse-action-btn" @click="toggleConnection">
          {{ paused ? (isZh ? '恢复连接' : 'Resume') : (isZh ? '暂停流' : 'Pause') }}
        </button>
      </div>
    </header>

    <!-- 实时脉冲柱形波形条（由真实 SSE 吞吐驱动） -->
    <div class="sse-wave-strip" aria-hidden="true">
      <div class="sse-wave-bars">
        <span
          v-for="bar in pulseBars"
          :key="bar.key"
          class="sse-wave-bar"
          :class="`provider-${bar.provider}`"
          :style="{ height: `${bar.heightPct}%` }"
          :title="bar.tooltip"
        />
      </div>
      <div class="sse-wave-meta">
        <span>{{ isZh ? '实时帧率' : 'Window' }}: {{ filteredTicks.length }} {{ isZh ? '条样本' : 'ticks' }}</span>
        <span>{{ isZh ? '累计观测吞吐' : 'Observed' }}: {{ formatCompactNumber(observedTokens) }} tok</span>
      </div>
    </div>

    <!-- 原始 SSE 报文检视窗（可证真原生 SSE 推送） -->
    <pre v-if="showRawFrame" class="sse-raw-box">{{ latestRawFrame }}</pre>

    <!-- 严格脱敏实时请求列表 -->
    <div v-if="filteredTicks.length" class="sse-feed-list">
      <div
        v-for="tick in filteredTicks"
        :key="`${tick.seq}-${tick.ts}`"
        class="sse-feed-row"
      >
        <span class="sse-row-time">{{ formatClock(tick.ts) }}</span>
        <span class="sse-provider-chip" :class="`provider-${tick.provider}`">
          {{ providerDisplay(tick.provider) }}
        </span>
        <span class="sse-row-model" :title="tick.model">{{ tick.model }}</span>
        <span class="sse-row-metric">
          <strong>{{ formatCompactNumber(tick.total_tokens) }}</strong>
          <small>tok</small>
        </span>
        <span class="sse-row-metric hidden sm:inline-flex">
          <strong>{{ tick.ttft_ms > 0 ? formatMs(tick.ttft_ms) : '-' }}</strong>
          <small>TTFT</small>
        </span>
        <span class="sse-row-metric hidden md:inline-flex">
          <strong>{{ tick.tps > 0 ? tick.tps.toFixed(1) : '-' }}</strong>
          <small>tok/s</small>
        </span>
        <span class="sse-row-badges">
          <span v-if="tick.ultrafast" class="sse-mini-tag tag-fast">⚡ UltraFast</span>
          <span v-if="tick.cache_hit" class="sse-mini-tag tag-cache">Cache</span>
          <span
            class="sse-mini-tag"
            :class="tick.verified ? 'tag-verified' : 'tag-warn'"
          >
            {{ tick.verified ? '✓ Verified' : 'Mismatch' }}
          </span>
        </span>
      </div>
    </div>

    <div v-else class="sse-empty-state">
      <span class="sse-conn-dot" aria-hidden="true" />
      <span>
        {{
          connectionState === 'connected'
            ? (isZh ? 'SSE 通道已连通，静待下一笔全站请求流过…' : 'SSE connected, awaiting live gateway traffic…')
            : (isZh ? '正在建立实时事件流连接…' : 'Establishing live SSE stream…')
        }}
      </span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  getPublicTelemetryStreamUrl,
  type PublicTelemetryTick,
} from '@/api/publicTelemetry'

const MAX_DISPLAY_TICKS = 18
const MAX_STORED_TICKS = 48

const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

const ticks = ref<PublicTelemetryTick[]>([])
const selectedProvider = ref<'all' | 'openai' | 'anthropic' | 'gemini'>('all')
const connectionState = ref<'connecting' | 'connected' | 'paused' | 'reconnecting'>('connecting')
const paused = ref(false)
const showRawFrame = ref(false)
const latestRawFrame = ref('event: snapshot\ndata: {"ticks":[]}')

let eventSource: EventSource | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null

const providerTabs = computed(() => [
  { value: 'all' as const, label: isZh.value ? '全部' : 'All' },
  { value: 'openai' as const, label: 'OpenAI' },
  { value: 'anthropic' as const, label: 'Claude' },
  { value: 'gemini' as const, label: 'Gemini' },
])

const connectionLabel = computed(() => {
  switch (connectionState.value) {
    case 'connected':
      return isZh.value ? 'SSE 实时连通' : 'SSE Live'
    case 'paused':
      return isZh.value ? '已暂停' : 'Paused'
    case 'reconnecting':
      return isZh.value ? '自动重连中' : 'Reconnecting'
    default:
      return isZh.value ? '握手连接中' : 'Connecting'
  }
})

const filteredTicks = computed(() => {
  const list =
    selectedProvider.value === 'all'
      ? ticks.value
      : ticks.value.filter((item) => item.provider === selectedProvider.value)
  return list.slice(0, MAX_DISPLAY_TICKS)
})

const observedTokens = computed(() =>
  filteredTicks.value.reduce((acc, item) => acc + Math.max(0, item.total_tokens || 0), 0)
)

const pulseBars = computed(() => {
  const source = filteredTicks.value.slice(0, 32).reverse()
  const maxTok = Math.max(500, ...source.map((t) => t.total_tokens || 0))
  const padCount = Math.max(0, 32 - source.length)
  const bars: Array<{ key: string; provider: string; heightPct: number; tooltip: string }> = []
  for (let i = 0; i < padCount; i++) {
    bars.push({
      key: `pad-${i}`,
      provider: 'idle',
      heightPct: 12,
      tooltip: '',
    })
  }
  for (const item of source) {
    const ratio = Math.min(1, Math.sqrt(Math.max(1, item.total_tokens) / maxTok))
    bars.push({
      key: `tick-${item.seq}-${item.ts}`,
      provider: item.provider || 'other',
      heightPct: Math.max(18, Math.round(ratio * 100)),
      tooltip: `${item.model} · ${item.total_tokens.toLocaleString()} tok`,
    })
  }
  return bars
})

function connectSSE() {
  disconnectSSE(false)
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return
  connectionState.value = 'connecting'
  const es = new EventSource(getPublicTelemetryStreamUrl(), { withCredentials: false })
  eventSource = es

  es.onopen = () => {
    connectionState.value = 'connected'
  }

  es.addEventListener('snapshot', (ev: MessageEvent) => {
    connectionState.value = 'connected'
    latestRawFrame.value = `event: snapshot\ndata: ${String(ev.data).slice(0, 420)}`
    try {
      const parsed = JSON.parse(String(ev.data)) as { ticks?: PublicTelemetryTick[] }
      if (Array.isArray(parsed.ticks) && parsed.ticks.length > 0) {
        const newestFirst = [...parsed.ticks].reverse().slice(0, MAX_STORED_TICKS)
        ticks.value = newestFirst
      }
    } catch {
      // 忽略格式异常帧
    }
  })

  es.addEventListener('token_tick', (ev: MessageEvent) => {
    connectionState.value = 'connected'
    latestRawFrame.value = `event: token_tick\ndata: ${String(ev.data)}`
    try {
      const tick = JSON.parse(String(ev.data)) as PublicTelemetryTick
      if (!tick || !tick.model) return
      ticks.value = [tick, ...ticks.value].slice(0, MAX_STORED_TICKS)
    } catch {
      // 忽略格式异常帧
    }
  })

  es.onerror = () => {
    if (paused.value) return
    connectionState.value = 'reconnecting'
    es.close()
    eventSource = null
    if (reconnectTimer) clearTimeout(reconnectTimer)
    reconnectTimer = setTimeout(() => {
      if (!paused.value) connectSSE()
    }, 3500)
  }
}

function disconnectSSE(markPaused: boolean) {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (eventSource) {
    eventSource.close()
    eventSource = null
  }
  if (markPaused) {
    connectionState.value = 'paused'
  }
}

function toggleConnection() {
  if (paused.value) {
    paused.value = false
    connectSSE()
  } else {
    paused.value = true
    disconnectSSE(true)
  }
}

function providerDisplay(provider: string): string {
  switch (provider) {
    case 'openai':
      return 'OpenAI'
    case 'anthropic':
      return 'Claude'
    case 'gemini':
      return 'Gemini'
    default:
      return 'Model'
  }
}

function formatClock(iso: string): string {
  if (!iso) return '--:--:--'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '--:--:--'
  return date.toLocaleTimeString(undefined, { hour12: false })
}

function formatMs(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`
  return `${Math.round(ms)}ms`
}

function formatCompactNumber(val: number): string {
  if (!Number.isFinite(val)) return '0'
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
  if (val >= 10_000) return `${(val / 1_000).toFixed(1)}K`
  return val.toLocaleString()
}

onMounted(() => {
  connectSSE()
})

onBeforeUnmount(() => {
  paused.value = true
  disconnectSSE(false)
})
</script>

<style scoped>
.sse-oscilloscope-panel {
  border: 1px solid var(--border);
  border-radius: var(--radius-panel, 15px);
  background: var(--surface);
  box-shadow: inset 0 1px 0 var(--glass-highlight), var(--panel-shadow);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sse-panel-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.sse-panel-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 640;
  color: var(--text);
  letter-spacing: -0.02em;
}

.sse-panel-sub {
  margin: 4px 0 0;
  font-size: 11.5px;
  color: var(--muted);
}

.sse-conn-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  color: var(--muted);
}

.sse-conn-badge.state-connected {
  border-color: color-mix(in srgb, var(--theme-success, #16a34a) 40%, transparent);
  background: color-mix(in srgb, var(--theme-success, #16a34a) 12%, transparent);
  color: var(--theme-success, #15803d);
}

.sse-conn-badge.state-reconnecting {
  border-color: color-mix(in srgb, var(--theme-warning, #d97706) 40%, transparent);
  background: color-mix(in srgb, var(--theme-warning, #d97706) 12%, transparent);
  color: var(--theme-warning, #b45309);
}

.sse-conn-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
  display: inline-block;
}

.sse-proto-tag {
  font-family: var(--font-mono);
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  color: var(--muted);
}

.sse-panel-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sse-filter-group {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  gap: 2px;
}

.sse-filter-pill {
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 7px;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.sse-filter-pill.is-active {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.sse-action-btn {
  border: 1px solid var(--border);
  background: var(--surface-soft);
  color: var(--text);
  font-size: 11px;
  font-weight: 600;
  padding: 5px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.sse-action-btn:hover,
.sse-action-btn.is-active {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  color: var(--accent);
}

.sse-wave-strip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 11px;
  border: 1px solid color-mix(in srgb, var(--border) 82%, transparent);
  background: var(--surface-soft);
}

.sse-wave-bars {
  display: grid;
  grid-template-columns: repeat(32, minmax(0, 1fr));
  align-items: flex-end;
  gap: 3px;
  height: 36px;
}

.sse-wave-bar {
  display: block;
  width: 100%;
  border-radius: 3px 3px 1px 1px;
  transition: height 0.25s ease;
}

.sse-wave-bar.provider-idle {
  background: color-mix(in srgb, var(--border) 60%, transparent);
}

.sse-wave-bar.provider-openai {
  background: linear-gradient(180deg, #10b981, #059669);
}

.sse-wave-bar.provider-anthropic {
  background: linear-gradient(180deg, #f59e0b, #d97706);
}

.sse-wave-bar.provider-gemini {
  background: linear-gradient(180deg, #3b82f6, #2563eb);
}

.sse-wave-bar.provider-other {
  background: var(--accent);
}

.sse-wave-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--muted);
}

.sse-raw-box {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface-soft) 92%, #000 8%);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.5;
  color: var(--text);
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.sse-feed-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 280px;
  overflow-y: auto;
  padding-right: 2px;
}

.sse-feed-row {
  display: grid;
  grid-template-columns: 64px 66px minmax(110px, 1fr) 76px auto;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--border) 68%, transparent);
  background: color-mix(in srgb, var(--surface-soft) 65%, transparent);
  font-size: 11.5px;
}

@media (min-width: 640px) {
  .sse-feed-row {
    grid-template-columns: 64px 66px minmax(120px, 1fr) 74px 72px auto;
  }
}

@media (min-width: 768px) {
  .sse-feed-row {
    grid-template-columns: 64px 66px minmax(120px, 1fr) 74px 72px 76px auto;
  }
}

.sse-row-time {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.sse-provider-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 1.5px 6px;
  border-radius: 6px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
}

.sse-provider-chip.provider-openai {
  background: rgba(16, 185, 129, 0.14);
  color: #059669;
}

.sse-provider-chip.provider-anthropic {
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
}

.sse-provider-chip.provider-gemini {
  background: rgba(59, 130, 246, 0.14);
  color: #2563eb;
}

.sse-provider-chip.provider-other {
  background: var(--accent-soft);
  color: var(--accent);
}

.sse-row-model {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sse-row-metric {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.sse-row-metric small {
  font-size: 9.5px;
  color: var(--muted);
}

.sse-row-badges {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  flex-wrap: wrap;
}

.sse-mini-tag {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.sse-mini-tag.tag-fast {
  background: rgba(245, 158, 11, 0.14);
  color: #b45309;
}

.sse-mini-tag.tag-cache {
  background: rgba(59, 130, 246, 0.13);
  color: #2563eb;
}

.sse-mini-tag.tag-verified {
  background: rgba(22, 163, 74, 0.13);
  color: #15803d;
}

.sse-mini-tag.tag-warn {
  background: rgba(220, 38, 38, 0.13);
  color: #b91c1c;
}

.sse-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 22px 12px;
  border-radius: 10px;
  border: 1px dashed var(--border);
  font-size: 12px;
  color: var(--muted);
}
</style>
