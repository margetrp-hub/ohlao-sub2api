<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ArrowUpRight, RefreshCw, Sun, CloudSun, Cloud, CloudLightning, Sparkles } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { usePublicTelemetryHealth } from '@/composables/usePublicTelemetryHealth'
import type { PublicTelemetryProviderRadar } from '@/api/publicTelemetry'

const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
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
const triggerRef = ref<HTMLElement | null>(null)
const popoverRef = ref<HTMLElement | null>(null)
const popoverStyle = ref<Record<string, string>>({})
let rotateTimer: number | null = null

const providers = computed(() => overview.value?.providers ?? [])

const aggregateRate = computed(() => overview.value?.success_rate ?? null)

const overallCode = computed<'sunny' | 'breeze' | 'cloudy' | 'storm' | 'calm'>(() => {
  const state = overview.value?.health_state
  const rate = aggregateRate.value
  if (state === 'outage' || (rate !== null && rate < 85)) return 'storm'
  if (state === 'degraded' || (rate !== null && rate < 96)) return 'cloudy'
  if (rate !== null && rate >= 99) return 'sunny'
  if (rate !== null) return 'breeze'
  return 'calm'
})

function weatherIcon(code: string): Component {
  switch (code) {
    case 'sunny':
      return Sun
    case 'breeze':
      return CloudSun
    case 'cloudy':
      return Cloud
    case 'storm':
      return CloudLightning
    default:
      return Sparkles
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
        return '多云'
      case 'storm':
        return '波动'
      default:
        return '平稳'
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
      return 'Alert'
    default:
      return 'Calm'
  }
}

function overallStatusLabel(code: string): string {
  if (isZh.value) {
    switch (code) {
      case 'sunny':
      case 'breeze':
        return '全站畅通'
      case 'cloudy':
        return '轻微波动'
      case 'storm':
        return '部分异常'
      default:
        return '平稳待机'
    }
  }
  switch (code) {
    case 'sunny':
    case 'breeze':
      return 'All Clear'
    case 'cloudy':
      return 'Minor Dip'
    case 'storm':
      return 'Degraded'
    default:
      return 'Standby'
  }
}

function shortProviderName(p: PublicTelemetryProviderRadar): string {
  switch (p.provider) {
    case 'openai':
      return 'OpenAI'
    case 'anthropic':
      return 'Claude'
    case 'gemini':
      return 'Gemini'
    default:
      return p.display_name || p.provider
  }
}

function providerTone(p: PublicTelemetryProviderRadar): 'healthy' | 'warning' | 'critical' | 'idle' {
  if (p.local_status === 'idle') return 'idle'
  if (p.local_success_rate >= 97.5) return 'healthy'
  if (p.local_success_rate >= 90) return 'warning'
  return 'critical'
}

function providerStatusText(p: PublicTelemetryProviderRadar): string {
  const tone = providerTone(p)
  if (isZh.value) {
    if (tone === 'healthy') return '畅通'
    if (tone === 'warning') return '轻度波动'
    if (tone === 'critical') return '异常'
    return '待机'
  }
  if (tone === 'healthy') return 'Healthy'
  if (tone === 'warning') return 'Mild Dip'
  if (tone === 'critical') return 'Issue'
  return 'Idle'
}

function officialChip(p: PublicTelemetryProviderRadar): { text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' } {
  const st = (p.official_status || '').toLowerCase()
  const routed = p.blame_verdict === 'official_issue_routed'
  if (st === 'operational') {
    return { text: isZh.value ? '官方正常' : 'Official OK', tone: 'ok' }
  }
  if (st === 'degraded' || st === 'partial_outage') {
    return {
      text: isZh.value ? (routed ? '官方波动·已护航' : '官方波动') : routed ? 'Official Dip · Routed' : 'Official Dip',
      tone: 'warn',
    }
  }
  if (st === 'major_outage') {
    return {
      text: isZh.value ? (routed ? '官方故障·备池护航' : '官方故障') : routed ? 'Official Down · Routed' : 'Official Outage',
      tone: 'bad',
    }
  }
  return { text: isZh.value ? '官方检测中' : 'Official N/A', tone: 'muted' }
}

function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--'
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.round(ms)}ms`
}

function barPercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '0%'
  return `${Math.max(4, Math.min(100, rate))}%`
}

const slides = computed(() => {
  const base: Array<{ key: string; code: string; label: string; rate: number | null }> = [
    {
      key: 'overall',
      code: overallCode.value,
      label: isZh.value ? `AI天气·${weatherLabel(overallCode.value)}` : `AI · ${weatherLabel(overallCode.value)}`,
      rate: aggregateRate.value,
    },
  ]
  for (const p of providers.value) {
    if (p.local_status === 'idle') continue
    base.push({
      key: p.provider,
      code: p.weather_code,
      label: shortProviderName(p),
      rate: Number(p.local_success_rate.toFixed(1)),
    })
  }
  return base
})

const currentSlide = computed(() => {
  const list = slides.value
  return list[slideIndex.value % list.length] || list[0]
})

function updatePosition() {
  if (typeof window === 'undefined' || !triggerRef.value) return
  const rect = triggerRef.value.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const margin = 12
  const width = Math.min(392, vw - margin * 2)
  let left = rect.left
  if (left + width > vw - margin) {
    left = rect.right - width
  }
  left = Math.max(margin, Math.min(left, vw - width - margin))
  const top = Math.max(margin, Math.min(rect.bottom + 8, vh - 160))
  const maxHeight = Math.max(220, vh - top - margin)
  popoverStyle.value = {
    position: 'fixed',
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(maxHeight)}px`,
  }
}

function toggleOpen() {
  open.value = !open.value
  if (open.value) {
    void refresh(false)
    void nextTick(() => updatePosition())
  }
}

function goMonitor() {
  open.value = false
  void router.push('/monitor')
}

function onDocClick(event: MouseEvent) {
  if (!open.value) return
  const target = event.target as Node
  if (rootRef.value?.contains(target) || popoverRef.value?.contains(target)) return
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    open.value = false
  }
}

let scrollRafId: number | null = null
let scrollDirty = false

function cancelScrollFrame() {
  if (scrollRafId !== null) {
    cancelAnimationFrame(scrollRafId)
    scrollRafId = null
  }
  scrollDirty = false
}

function onViewportChange() {
  if (open.value) updatePosition()
}

function onScrollViewportChange() {
  if (!open.value) return
  if (scrollRafId !== null) {
    scrollDirty = true
    return
  }
  updatePosition()
  scrollRafId = requestAnimationFrame(() => {
    scrollRafId = null
    if (scrollDirty) {
      scrollDirty = false
      if (open.value) updatePosition()
    }
  })
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onViewportChange, { passive: true })
  window.addEventListener('scroll', onScrollViewportChange, { passive: true, capture: true })
  rotateTimer = window.setInterval(() => {
    if (open.value || hovered.value || slides.value.length <= 1) return
    slideIndex.value = (slideIndex.value + 1) % slides.value.length
  }, 4500)
})

onBeforeUnmount(() => {
  cancelScrollFrame()
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onScrollViewportChange, true)
  if (rotateTimer !== null) {
    window.clearInterval(rotateTimer)
    rotateTimer = null
  }
})
</script>

<template>
  <div v-if="isVisible" ref="rootRef" class="pearl-weather-wrap">
    <button
      ref="triggerRef"
      type="button"
      class="pearl-weather-pill"
      :class="[`is-${currentSlide.code}`, { 'is-compact': props.compact }]"
      :aria-expanded="open"
      :title="isZh ? '点击查看主流 AI 平台实时状态' : 'Click to inspect live AI provider status'"
      @mouseenter="hovered = true"
      @mouseleave="hovered = false"
      @click.stop="toggleOpen"
    >
      <span :key="currentSlide.key" class="pearl-weather-slide">
        <span class="pearl-weather-emoji" :class="`is-${currentSlide.code}`" aria-hidden="true">
          <component :is="weatherIcon(currentSlide.code)" :size="13" />
        </span>
        <span class="pearl-weather-label">{{ currentSlide.label }}</span>
        <span v-if="currentSlide.rate !== null" class="pearl-weather-rate">{{ currentSlide.rate }}%</span>
      </span>
      <ChevronDown :size="12" class="pearl-weather-caret" :class="{ 'is-open': open }" aria-hidden="true" />
    </button>

    <Teleport to="body">
      <Transition name="pearl-weather-pop">
        <div
          v-if="open"
          ref="popoverRef"
          class="pearl-weather-popover"
          :style="popoverStyle"
          role="dialog"
          :aria-label="isZh ? 'AI 实时状态概览' : 'Live AI Status Overview'"
          @click.stop
        >
          <header class="pearl-weather-pop-head">
            <div class="pearl-weather-head-top">
              <div class="pearl-weather-head-title">
                <span class="pearl-weather-head-emoji" :class="`is-${overallCode}`" aria-hidden="true">
                  <component :is="weatherIcon(overallCode)" :size="18" />
                </span>
                <div>
                  <div class="pearl-weather-head-row">
                    <strong>{{ isZh ? 'AI 实时天气' : 'Live AI Status' }}</strong>
                    <span class="pearl-weather-state-chip" :class="`is-${overallCode}`">
                      {{ overallStatusLabel(overallCode) }}
                    </span>
                  </div>
                  <p class="pearl-weather-head-sub">
                    {{
                      isZh
                        ? '近 1 小时实测可用率（已排除客户端错参）'
                        : 'Last 1h filtered availability (client errors excluded)'
                    }}
                  </p>
                </div>
              </div>
              <div class="pearl-weather-head-actions">
                <strong v-if="aggregateRate !== null" class="pearl-weather-hero-rate" :class="`is-${overallCode}`">
                  {{ aggregateRate.toFixed(1) }}%
                </strong>
                <button
                  type="button"
                  class="pearl-weather-refresh"
                  :disabled="loading"
                  :title="isZh ? '刷新状态' : 'Refresh'"
                  @click="refresh(true)"
                >
                  <RefreshCw :size="13" :class="{ 'animate-spin': loading }" />
                </button>
              </div>
            </div>
            <div v-if="aggregateRate !== null" class="pearl-weather-hero-bar" aria-hidden="true">
              <span class="pearl-weather-hero-fill" :class="`is-${overallCode}`" :style="{ width: barPercent(aggregateRate) }" />
            </div>
          </header>

          <div v-if="providers.length" class="pearl-weather-list">
            <div v-for="p in providers" :key="p.provider" class="pearl-weather-card">
              <div class="pearl-weather-card-top">
                <div class="pearl-weather-card-name">
                  <span class="pearl-weather-dot" :class="`is-${providerTone(p)}`" aria-hidden="true" />
                  <strong>{{ shortProviderName(p) }}</strong>
                  <span class="pearl-weather-pill-tag" :class="`is-${providerTone(p)}`">
                    {{ providerStatusText(p) }}
                  </span>
                </div>
                <strong class="pearl-weather-card-rate" :class="`is-${providerTone(p)}`">
                  {{ p.local_status !== 'idle' ? `${p.local_success_rate.toFixed(1)}%` : '--' }}
                </strong>
              </div>

              <div class="pearl-weather-meter" aria-hidden="true">
                <span
                  class="pearl-weather-meter-fill"
                  :class="`is-${providerTone(p)}`"
                  :style="{ width: p.local_status !== 'idle' ? barPercent(p.local_success_rate) : '0%' }"
                />
              </div>

              <div class="pearl-weather-meta">
                <span class="pearl-weather-meta-chip" :class="`is-off-${officialChip(p).tone}`">
                  <i class="pearl-weather-mini-dot" aria-hidden="true" />
                  {{ officialChip(p).text }}
                </span>
                <span v-if="p.avg_ttft_ms > 0" class="pearl-weather-meta-chip">
                  {{ isZh ? '首字' : 'TTFT' }} {{ formatLatency(p.avg_ttft_ms) }}
                </span>
                <span v-if="p.avg_tps > 0" class="pearl-weather-meta-chip">
                  {{ Math.round(p.avg_tps) }} tok/s
                </span>
                <span v-else-if="p.cache_hit_rate > 0" class="pearl-weather-meta-chip">
                  {{ isZh ? '缓存' : 'Cache' }} {{ Math.round(p.cache_hit_rate) }}%
                </span>
              </div>
            </div>
          </div>
          <div v-else class="pearl-weather-empty">
            {{ isZh ? '正在同步全站实时通道状态…' : 'Syncing live channel telemetry…' }}
          </div>

          <footer class="pearl-weather-pop-foot">
            <button type="button" class="pearl-weather-link" @click="goMonitor">
              <span>{{ isZh ? '查看全部分组监控与测速' : 'Open Full Status Monitor & Speed Test' }}</span>
              <ArrowUpRight :size="14" />
            </button>
          </footer>
        </div>
      </Transition>
    </Teleport>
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
  border-radius: var(--ui-badge-radius, var(--radius-control, 999px));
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

.pearl-weather-pill.is-compact {
  padding: 0 8px;
  gap: 4px;
}

.pearl-weather-pill.is-compact .pearl-weather-label {
  display: none;
}

@container pearl-content (max-width: 740px) {
  .pearl-weather-pill { padding: 0 8px; gap: 4px; }
  .pearl-weather-label { display: none; }
}

.pearl-weather-pill.is-sunny,
.pearl-weather-pill.is-breeze {
  border-color: color-mix(in srgb, var(--success) 30%, var(--border));
  background: color-mix(in srgb, var(--success) 7%, var(--surface));
}

.pearl-weather-pill.is-cloudy {
  border-color: color-mix(in srgb, var(--warning) 36%, var(--border));
  background: color-mix(in srgb, var(--warning) 8%, var(--surface));
}

.pearl-weather-pill.is-storm {
  border-color: color-mix(in srgb, var(--danger) 38%, var(--border));
  background: color-mix(in srgb, var(--danger) 8%, var(--surface));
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

.pearl-weather-emoji {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  color: color-mix(in srgb, var(--accent) 88%, var(--text));
}
.pearl-weather-emoji.is-sunny { color: var(--warning); }
.pearl-weather-emoji.is-breeze { color: var(--success); }
.pearl-weather-emoji.is-cloudy { color: var(--warning); }
.pearl-weather-emoji.is-storm { color: var(--danger); }

.pearl-weather-label {
  font-weight: 560;
}

.pearl-weather-rate {
  font-family: var(--font-mono, monospace);
  font-size: 12px;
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

.pearl-weather-pop-enter-active,
.pearl-weather-pop-leave-active {
  transition: opacity 150ms ease, transform 150ms ease;
}

.pearl-weather-pop-enter-from,
.pearl-weather-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}

.pearl-weather-popover {
  z-index: 1200;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--ui-shadow-popover, 0 20px 52px rgba(15, 23, 42, 0.18)), 0 4px 14px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}

.pearl-weather-pop-head {
  flex: none;
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-soft);
}

.pearl-weather-head-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.pearl-weather-head-title {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}

.pearl-weather-head-emoji {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 2px;
  flex: none;
  color: var(--accent);
}
.pearl-weather-head-emoji.is-sunny { color: var(--warning); }
.pearl-weather-head-emoji.is-breeze { color: var(--success); }
.pearl-weather-head-emoji.is-cloudy { color: var(--warning); }
.pearl-weather-head-emoji.is-storm { color: var(--danger); }

.pearl-weather-head-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pearl-weather-head-row strong {
  font-size: 14px;
  font-weight: 650;
  line-height: 1.25;
}

.pearl-weather-head-sub {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.35;
  color: var(--muted);
}

.pearl-weather-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.pearl-weather-hero-rate {
  font-family: var(--font-mono, monospace);
  font-size: 18px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.pearl-weather-hero-rate.is-sunny,
.pearl-weather-hero-rate.is-breeze {
  color: var(--success);
}

.pearl-weather-hero-rate.is-cloudy {
  color: var(--warning);
}

.pearl-weather-hero-rate.is-storm {
  color: var(--danger);
}

.pearl-weather-state-chip {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--muted) 14%, transparent);
  color: var(--muted);
}

.pearl-weather-state-chip.is-sunny,
.pearl-weather-state-chip.is-breeze {
  background: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--success);
}

.pearl-weather-state-chip.is-cloudy {
  background: color-mix(in srgb, var(--warning) 16%, transparent);
  color: var(--warning);
}

.pearl-weather-state-chip.is-storm {
  background: color-mix(in srgb, var(--danger) 15%, transparent);
  color: var(--danger);
}

.pearl-weather-hero-bar {
  margin-top: 10px;
  height: 5px;
  width: 100%;
  border-radius: 999px;
  background: color-mix(in srgb, var(--border) 80%, transparent);
  overflow: hidden;
}

.pearl-weather-hero-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 260ms ease;
}

.pearl-weather-hero-fill.is-sunny,
.pearl-weather-hero-fill.is-breeze {
  background: linear-gradient(90deg, color-mix(in srgb, var(--success) 76%, var(--surface)), var(--success));
}

.pearl-weather-hero-fill.is-cloudy {
  background: linear-gradient(90deg, color-mix(in srgb, var(--warning) 76%, var(--surface)), var(--warning));
}

.pearl-weather-hero-fill.is-storm {
  background: linear-gradient(90deg, color-mix(in srgb, var(--danger) 76%, var(--surface)), var(--danger));
}

.pearl-weather-refresh {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease;
}

.pearl-weather-refresh:hover {
  color: var(--text);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}

.pearl-weather-list {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pearl-weather-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
  background: color-mix(in srgb, var(--surface-soft) 55%, var(--surface));
}

.pearl-weather-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pearl-weather-card-name {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.pearl-weather-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex: none;
  background: var(--muted);
}

.pearl-weather-dot.is-healthy {
  background: var(--success);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--success) 18%, transparent);
}

.pearl-weather-dot.is-warning {
  background: var(--warning);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--warning) 18%, transparent);
}

.pearl-weather-dot.is-critical {
  background: var(--danger);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 18%, transparent);
}

.pearl-weather-card-name strong {
  font-size: 13.5px;
  font-weight: 650;
  white-space: nowrap;
}

.pearl-weather-pill-tag {
  font-size: 12px;
  font-weight: 550;
  line-height: 1.2;
  padding: 2px 7px;
  border-radius: 999px;
  white-space: nowrap;
  background: color-mix(in srgb, var(--muted) 12%, transparent);
  color: var(--muted);
}

.pearl-weather-pill-tag.is-healthy {
  background: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.pearl-weather-pill-tag.is-warning {
  background: color-mix(in srgb, var(--warning) 14%, transparent);
  color: var(--warning);
}

.pearl-weather-pill-tag.is-critical {
  background: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}

.pearl-weather-card-rate {
  font-family: var(--font-mono, monospace);
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  flex: none;
}

.pearl-weather-card-rate.is-healthy {
  color: var(--success);
}

.pearl-weather-card-rate.is-warning {
  color: var(--warning);
}

.pearl-weather-card-rate.is-critical {
  color: var(--danger);
}

.pearl-weather-card-rate.is-idle {
  color: var(--muted);
}

.pearl-weather-meter {
  margin-top: 8px;
  height: 4px;
  width: 100%;
  border-radius: 999px;
  background: color-mix(in srgb, var(--border) 80%, transparent);
  overflow: hidden;
}

.pearl-weather-meter-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 240ms ease;
}

.pearl-weather-meter-fill.is-healthy {
  background: var(--success);
}

.pearl-weather-meter-fill.is-warning {
  background: var(--warning);
}

.pearl-weather-meter-fill.is-critical {
  background: var(--danger);
}

.pearl-weather-meter-fill.is-idle {
  background: var(--muted);
}

.pearl-weather-meta {
  margin-top: 8px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.pearl-weather-meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  line-height: 1.25;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pearl-weather-mini-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: currentColor;
}

.pearl-weather-meta-chip.is-off-ok {
  color: var(--success);
  border-color: color-mix(in srgb, var(--success) 24%, transparent);
  background: color-mix(in srgb, var(--success) 7%, var(--surface));
}

.pearl-weather-meta-chip.is-off-warn {
  color: var(--warning);
  border-color: color-mix(in srgb, var(--warning) 28%, transparent);
  background: color-mix(in srgb, var(--warning) 8%, var(--surface));
}

.pearl-weather-meta-chip.is-off-bad {
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 28%, transparent);
  background: color-mix(in srgb, var(--danger) 8%, var(--surface));
}

.pearl-weather-empty {
  padding: 24px 16px;
  text-align: center;
  font-size: 12.5px;
  color: var(--muted);
}

.pearl-weather-pop-foot {
  flex: none;
  padding: 10px 12px;
  border-top: 1px solid var(--border);
  background: var(--surface-soft);
}

.pearl-weather-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}

.pearl-weather-link:hover {
  border-color: var(--accent);
  color: var(--accent);
}

@media (prefers-reduced-motion: reduce) {
  .pearl-weather-tick-enter-active,
  .pearl-weather-tick-leave-active,
  .pearl-weather-pop-enter-active,
  .pearl-weather-pop-leave-active,
  .pearl-weather-hero-fill,
  .pearl-weather-meter-fill {
    transition: none;
  }
}
</style>
