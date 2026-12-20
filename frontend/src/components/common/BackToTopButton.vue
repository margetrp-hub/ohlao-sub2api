<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowUp } from '@lucide/vue'

const SHOW_THRESHOLD_PX = 300
const RING_RADIUS = 18
const RING_CIRCUMFERENCE = Number((2 * Math.PI * RING_RADIUS).toFixed(2))

const route = useRoute()
let localeRef: { value: unknown } | null = null
try {
  localeRef = useI18n().locale
} catch {
  // 单元测试未挂载 i18n 时安全回退中文
}

const btnRef = ref<HTMLButtonElement | null>(null)
const visible = ref(false)
const progress = ref(0)
let rafId = 0
let activeScrollEl: HTMLElement | null = null

const isEn = computed(() => {
  if (localeRef) return String(localeRef.value || '').toLowerCase().startsWith('en')
  return typeof document !== 'undefined' && String(document.documentElement.lang || '').toLowerCase().startsWith('en')
})

const suppressed = computed(() => {
  if (route.meta?.authLayout) return true
  if (route.path === '/setup') return true
  const fs = String(route.query?.fullscreen ?? '')
  return fs === '1' || fs === 'true'
})

const dashOffset = computed(() => Number((RING_CIRCUMFERENCE * (1 - progress.value)).toFixed(2)))

function resolveScrollMetrics(): { top: number; max: number; target: HTMLElement | null } {
  const winTop = window.scrollY || document.documentElement.scrollTop || 0
  const docEl = document.documentElement
  const winMax = Math.max(0, docEl.scrollHeight - window.innerHeight)
  if (winTop > 0 || winMax > 80) {
    return { top: winTop, max: winMax, target: null }
  }
  if (activeScrollEl && activeScrollEl.isConnected) {
    const max = Math.max(0, activeScrollEl.scrollHeight - activeScrollEl.clientHeight)
    if (max > 80) {
      return { top: activeScrollEl.scrollTop, max, target: activeScrollEl }
    }
  }
  const mainEl = document.querySelector<HTMLElement>('.pearl-main, #main-content, main')
  if (mainEl) {
    const max = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight)
    if (mainEl.scrollTop > 0 && max > 80) {
      return { top: mainEl.scrollTop, max, target: mainEl }
    }
  }
  return { top: winTop, max: winMax, target: null }
}

function preserveFocusBeforeHide() {
  if (typeof document === 'undefined' || !btnRef.value) return
  if (document.activeElement !== btnRef.value) return
  const landmark = document.querySelector<HTMLElement>('#main-content, .oh-doc-article, .pearl-main, main')
  if (landmark) {
    if (!landmark.hasAttribute('tabindex')) {
      landmark.setAttribute('tabindex', '-1')
      landmark.addEventListener('blur', () => landmark.removeAttribute('tabindex'), { once: true })
    }
    landmark.focus({ preventScroll: true })
  } else {
    btnRef.value.blur()
  }
}

function updateScrollState() {
  rafId = 0
  if (suppressed.value || typeof window === 'undefined') {
    if (visible.value) {
      preserveFocusBeforeHide()
      visible.value = false
    }
    return
  }
  const { top, max } = resolveScrollMetrics()
  const nextVisible = top > SHOW_THRESHOLD_PX
  if (!nextVisible && visible.value) {
    preserveFocusBeforeHide()
  }
  visible.value = nextVisible
  progress.value = max > 0 ? Math.min(1, Math.max(0, top / max)) : 0
}

function scheduleUpdate(event?: Event) {
  if (event && event.target instanceof HTMLElement && event.target !== document.documentElement && event.target !== document.body) {
    if (event.target.scrollHeight - event.target.clientHeight > 120 && event.target.clientHeight >= window.innerHeight * 0.45) {
      activeScrollEl = event.target
    }
  }
  if (rafId) return
  rafId = window.requestAnimationFrame(updateScrollState)
}

function scrollToTop() {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const behavior: 'auto' | 'smooth' = prefersReduced ? 'auto' : 'smooth'
  const { target } = resolveScrollMetrics()
  if (target) {
    target.scrollTo({ top: 0, behavior })
  }
  window.scrollTo({ top: 0, behavior })
}

watch(
  () => route.fullPath,
  () => {
    activeScrollEl = null
    scheduleUpdate()
  }
)

onMounted(() => {
  window.addEventListener('scroll', scheduleUpdate, { passive: true, capture: true })
  window.addEventListener('resize', scheduleUpdate, { passive: true })
  updateScrollState()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleUpdate, true)
  window.removeEventListener('resize', scheduleUpdate)
  if (rafId) window.cancelAnimationFrame(rafId)
})
</script>

<template>
  <button
    v-if="!suppressed"
    ref="btnRef"
    type="button"
    class="pearl-back-to-top"
    :class="{ 'is-visible': visible }"
    :aria-label="isEn ? 'Back to top' : '返回顶部'"
    :title="isEn ? 'Back to top' : '返回顶部'"
    :tabindex="visible ? 0 : -1"
    @click="scrollToTop"
  >
    <svg class="pearl-btt-ring" viewBox="0 0 42 42" aria-hidden="true">
      <circle class="pearl-btt-track" cx="21" cy="21" :r="RING_RADIUS" />
      <circle
        class="pearl-btt-progress"
        cx="21"
        cy="21"
        :r="RING_RADIUS"
        :stroke-dasharray="RING_CIRCUMFERENCE"
        :stroke-dashoffset="dashOffset"
      />
    </svg>
    <ArrowUp :size="17" class="pearl-btt-icon" aria-hidden="true" />
  </button>
</template>

<style scoped>
.pearl-back-to-top {
  position: fixed;
  right: 20px;
  --return-inset: 24px;
  bottom: clamp(calc(var(--return-inset) + env(safe-area-inset-bottom)), var(--ai-troupe-clearance, 0px), 100dvh - 56px);
  z-index: 64;
  width: 42px;
  height: 42px;
  padding: 0;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--border, #222520) 72%, transparent);
  background: color-mix(in srgb, var(--surface, #ffffff) 88%, transparent);
  color: var(--text, #191c19);
  box-shadow: 0 10px 26px -10px rgba(15, 23, 42, 0.28);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  contain: layout style;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transform: translateY(12px) scale(0.94);
  transition:
    visibility 0.22s,
    opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
    background-color 0.16s ease,
    border-color 0.16s ease;
}

.pearl-back-to-top.is-visible {
  visibility: visible;
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0) scale(1);
}

.pearl-back-to-top:hover {
  transform: translateY(-2px) scale(1.03);
  border-color: color-mix(in srgb, var(--accent, #df4936) 52%, var(--border, #222520));
  background: var(--surface, #ffffff);
}

.pearl-back-to-top:active {
  transform: translateY(0) scale(0.96);
}

.pearl-back-to-top:focus-visible {
  outline: 2px solid var(--accent, #df4936);
  outline-offset: 3px;
}

.pearl-btt-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
  pointer-events: none;
}

.pearl-btt-track {
  fill: none;
  stroke: color-mix(in srgb, var(--text, #191c19) 10%, transparent);
  stroke-width: 2;
}

.pearl-btt-progress {
  fill: none;
  stroke: var(--accent, #df4936);
  stroke-width: 2.2;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.12s var(--ui-ease-out);
}

.pearl-btt-icon {
  position: relative;
  z-index: 1;
}

:global(html:has(.game-frame) .pearl-back-to-top) {
  display: none;
}

@media (max-width: 640px) {
  .pearl-back-to-top {
    right: 14px;
    --return-inset: 18px;
    width: 40px;
    height: 40px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pearl-back-to-top,
  .pearl-btt-progress {
    transition: none;
  }
}
</style>
