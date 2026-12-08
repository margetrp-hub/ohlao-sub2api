<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ArrowUpRight, RefreshCw } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { usePublicTelemetryHealth } from '@/composables/usePublicTelemetryHealth'

const app = useAppStore()
const router = useRouter()
const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

// 严格遵守分站白标隔离：仅主站展示全站 AI 天气预报，分站零展示
const isVisible = computed(() => {
  const injected =
    typeof window !== 'undefined'
      ? (window as unknown as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__
      : undefined
  if (app.isSubsite || app.cachedPublicSettings?.is_subsite || injected?.is_subsite) {
    return false
  }
  return true
})

const { overview, loading, refresh } = usePublicTelemetryHealth()
const open = ref(false)
const hovered = ref(false)
const slideIndex = ref(0)
const rootRef = ref<HTMLElement | null>(null)
let rotateTimer: number | null = null

const providers = computed(() => overview.value?.providers ?? [])

const aggregateRate = computed<number | null>(() => {
  const list = providers.value.filter((p) => p.sample_count > 0)
  if (!list.length) return null
  const totalSamples = list.reduce((sum, p) => sum + p.sample_count, 0)
  if (totalSamples <= 0) return null
  const weighted = list.reduce((sum, p) => sum + p.local_success_rate * p.sample_count, 0)
  return Number((weighted / totalSamples).toFixed(1))
})

const overallCode = computed<'sunny' | 'breeze' | 'cloudy' | 'storm' | 'calm'>(() => {
  const state = overview.value?.health_state
  const rate = aggregateRate.value
  if (state === 'outage' || (rate !== null && rate < 80)) return 'storm'
  if (state === 'degraded' || (rate !== null && rate < 96)) return 'cloudy'
  if (rate !== null && rate >= 99) return 'sunny'
  if (rate !== null) return 'breeze'
  return 'calm'
})

function weatherEmoji(code: string): string {
  switch (code) {
    case 'sunny':
      return '☀️'
    case 'breeze':
      return '🌤️'
    case 'cloudy':
      return '⛅'
    case 'storm':
      return '⛈️'
    default:
      return '✨'
  }
}

function weatherLabel(code: string): string {
  if (isZh.value) {
    switch (code) {
      case 'sunny':
        return '晴朗'
      case 'breeze':
        return '微风'
      case 'cloudy':
        return '局部多云'
      case 'storm':
        return '雷阵雨'
      default:
        return '平稳待机'
    }
  }
  switch (code) {
    case 'sunny':
      return 'Sunny'
    case 'breeze':
      return 'Clear'
    case 'cloudy':
      return 'Cloudy'
    case 'storm':
      return 'Storm'
    default:
      return 'Calm'
  }
}

function blameTag(verdict: string): string {
  if (isZh.value) {
    switch (verdict) {
      case 'both_healthy':
        return '全绿直连'
      case 'official_issue_routed':
        return '官方波动·备池护航'
      case 'official_issue_impacted':
        return '官方接口告警'
      case 'local_degraded':
        return '线路调度中'
      default:
        return '低峰静默'
    }
  }
  switch (verdict) {
    case 'both_healthy':
      return 'All Clear'
    case 'official_issue_routed':
      return 'Upstream Alert · Routed'
    case 'official_issue_impacted':
      return 'Upstream Outage'
    case 'local_degraded':
      return 'Routing'
    default:
      return 'Idle'
  }
}

const slides = computed(() => {
  const base: Array<{ key: string; code: string; emoji: string; label: string; rate: number | null }> = [
    {
      key: 'overall',
      code: overallCode.value,
      emoji: weatherEmoji(overallCode.value),
      label: isZh.value ? `AI天气·${weatherLabel(overallCode.value)}` : `AI · ${weatherLabel(overallCode.value)}`,
      rate: aggregateRate.value,
    },
  ]
  for (const p of providers.value) {
    if (p.sample_count <= 0) continue
    base.push({
      key: p.provider,
      code: p.weather_code,
      emoji: weatherEmoji(p.weather_code),
      label: p.display_name || p.provider,
      rate: Number(p.local_success_rate.toFixed(1)),
    })
  }
  return base
})

const currentSlide = computed(() => {
  const list = slides.value
  return list[slideIndex.value % list.length] || list[0]
})

function toggleOpen() {
  open.value = !open.value
  if (open.value) {
    void refresh(false)
  }
}

function goMonitor() {
  open.value = false
  void router.push('/monitor')
}

function onDocClick(event: MouseEvent) {
  if (!open.value || !rootRef.value) return
  if (!rootRef.value.contains(event.target as Node)) {
    open.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    open.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  rotateTimer = window.setInterval(() => {
    if (open.value || hovered.value || slides.value.length <= 1) return
    slideIndex.value = (slideIndex.value + 1) % slides.value.length
  }, 4500)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  if (rotateTimer !== null) {
    window.clearInterval(rotateTimer)
    rotateTimer = null
  }
})
</script>

<template>
  <div v-if="isVisible" ref="rootRef" class="pearl-weather-wrap">
    <button
      type="button"
      class="pearl-weather-pill"
      :class="`is-${currentSlide.code}`"
      :aria-expanded="open"
      :title="isZh ? '点击查看全部 AI 厂商天气与实时可用率' : 'Click to inspect all AI provider weather'"
      @mouseenter="hovered = true"
      @mouseleave="hovered = false"
      @click.stop="toggleOpen"
    >
      <Transition name="pearl-weather-tick" mode="out-in">
        <span :key="currentSlide.key" class="pearl-weather-slide">
          <span class="pearl-weather-emoji" aria-hidden="true">{{ currentSlide.emoji }}</span>
          <span class="pearl-weather-label">{{ currentSlide.label }}</span>
          <span v-if="currentSlide.rate !== null" class="pearl-weather-rate">{{ currentSlide.rate }}%</span>
        </span>
      </Transition>
      <ChevronDown :size="12" class="pearl-weather-caret" :class="{ 'is-open': open }" aria-hidden="true" />
    </button>

    <div v-if="open" class="pearl-weather-popover" role="dialog" :aria-label="isZh ? 'AI 天气预报详情' : 'AI Weather Details'" @click.stop>
      <header class="pearl-weather-pop-head">
        <div>
          <strong>{{ weatherEmoji(overallCode) }} {{ isZh ? 'AI 天气预报' : 'AI Weather Forecast' }}</strong>
          <p v-if="aggregateRate !== null">
            {{
              isZh
                ? `近 1h 全站综合可用率 ${aggregateRate}% · 实时上游雷达`
                : `1h overall availability ${aggregateRate}% · Live upstream radar`
            }}
          </p>
          <p v-else>{{ isZh ? '实时监测主流 AI 厂商线路状态' : 'Live upstream & gateway health monitor' }}</p>
        </div>
        <button
          type="button"
          class="pearl-weather-refresh"
          :disabled="loading"
          :title="isZh ? '刷新天气' : 'Refresh'"
          @click="refresh(true)"
        >
          <RefreshCw :size="13" :class="{ 'animate-spin': loading }" />
        </button>
      </header>

      <div v-if="providers.length" class="pearl-weather-list">
        <div v-for="p in providers" :key="p.provider" class="pearl-weather-row">
          <div class="pearl-weather-row-main">
            <span class="pearl-weather-row-emoji" aria-hidden="true">{{ weatherEmoji(p.weather_code) }}</span>
            <div class="pearl-weather-row-copy">
              <div class="pearl-weather-row-top">
                <strong>{{ p.display_name || p.provider }}</strong>
                <span class="pearl-weather-tag" :class="`is-${p.weather_code}`">{{ blameTag(p.blame_verdict) }}</span>
              </div>
              <p>{{ p.weather_summary || p.weather_advice }}</p>
            </div>
          </div>
          <div class="pearl-weather-row-metric">
            <strong :class="`is-${p.weather_code}`">
              {{ p.sample_count > 0 ? `${p.local_success_rate.toFixed(1)}%` : '--' }}
            </strong>
            <small v-if="p.avg_ttft_ms > 0">{{ Math.round(p.avg_ttft_ms) }}ms</small>
          </div>
        </div>
      </div>
      <div v-else class="pearl-weather-empty">
        {{ isZh ? '正在同步全站上游天气样本…' : 'Syncing live upstream weather…' }}
      </div>

      <footer class="pearl-weather-pop-foot">
        <button type="button" class="pearl-weather-link" @click="goMonitor">
          <span>{{ isZh ? '查看完整状态监控与测速' : 'Open Full Status Monitor' }}</span>
          <ArrowUpRight :size="13" />
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.pearl-weather-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.pearl-weather-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  color: var(--text);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease, transform 160ms ease;
}

.pearl-weather-pill:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--surface);
}

.pearl-weather-pill.is-sunny,
.pearl-weather-pill.is-breeze {
  border-color: color-mix(in srgb, #16a34a 28%, var(--border));
  background: color-mix(in srgb, #16a34a 7%, var(--surface));
}

.pearl-weather-pill.is-cloudy {
  border-color: color-mix(in srgb, #d97706 34%, var(--border));
  background: color-mix(in srgb, #d97706 8%, var(--surface));
}

.pearl-weather-pill.is-storm {
  border-color: color-mix(in srgb, #dc2626 36%, var(--border));
  background: color-mix(in srgb, #dc2626 8%, var(--surface));
}

.pearl-weather-slide {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.pearl-weather-tick-enter-active,
.pearl-weather-tick-leave-active {
  transition: opacity 200ms ease, transform 200ms ease;
}

.pearl-weather-tick-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.pearl-weather-tick-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .pearl-weather-tick-enter-active,
  .pearl-weather-tick-leave-active {
    transition: none;
  }
}

.pearl-weather-emoji {
  font-size: 13px;
  line-height: 1;
}

.pearl-weather-label {
  font-weight: 560;
}

.pearl-weather-rate {
  font-family: var(--font-mono, monospace);
  font-size: 12.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.pearl-weather-caret {
  color: var(--muted);
  transition: transform 160ms ease;
}

.pearl-weather-caret.is-open {
  transform: rotate(180deg);
}

.pearl-weather-popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 120;
  width: min(368px, calc(100vw - 24px));
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 18px 46px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.06);
  overflow: hidden;
}

.pearl-weather-pop-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-soft);
}

.pearl-weather-pop-head strong {
  display: block;
  font-size: 13px;
  font-weight: 600;
}

.pearl-weather-pop-head p {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--muted);
}

.pearl-weather-refresh {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
}

.pearl-weather-refresh:hover {
  color: var(--text);
}

.pearl-weather-list {
  max-height: 280px;
  overflow-y: auto;
  padding: 6px 10px;
}

.pearl-weather-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 4px;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 65%, transparent);
}

.pearl-weather-row:last-child {
  border-bottom: 0;
}

.pearl-weather-row-main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.pearl-weather-row-emoji {
  font-size: 15px;
  line-height: 1.2;
  flex: none;
}

.pearl-weather-row-copy {
  min-width: 0;
  flex: 1;
}

.pearl-weather-row-top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.pearl-weather-row-top strong {
  font-size: 12px;
  font-weight: 600;
}

.pearl-weather-row-copy p {
  margin: 2px 0 0;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--muted);
}

.pearl-weather-tag {
  font-size: 12px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--muted);
}

.pearl-weather-tag.is-sunny,
.pearl-weather-tag.is-breeze {
  background: color-mix(in srgb, #16a34a 12%, transparent);
  color: #15803d;
}

.pearl-weather-tag.is-cloudy {
  background: color-mix(in srgb, #d97706 14%, transparent);
  color: #b45309;
}

.pearl-weather-tag.is-storm {
  background: color-mix(in srgb, #dc2626 14%, transparent);
  color: #b91c1c;
}

.pearl-weather-row-metric {
  text-align: right;
  flex: none;
  font-variant-numeric: tabular-nums;
}

.pearl-weather-row-metric strong {
  display: block;
  font-size: 12px;
  font-weight: 600;
}

.pearl-weather-row-metric strong.is-sunny,
.pearl-weather-row-metric strong.is-breeze {
  color: #16a34a;
}

.pearl-weather-row-metric strong.is-cloudy {
  color: #d97706;
}

.pearl-weather-row-metric strong.is-storm {
  color: #dc2626;
}

.pearl-weather-row-metric small {
  font-size: 12px;
  color: var(--muted);
}

.pearl-weather-empty {
  padding: 20px 14px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
}

.pearl-weather-pop-foot {
  padding: 8px 10px;
  border-top: 1px solid var(--border);
  background: var(--surface-soft);
}

.pearl-weather-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 100%;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.pearl-weather-link:hover {
  border-color: var(--accent);
  color: var(--accent);
}
</style>
