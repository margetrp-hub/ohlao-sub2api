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
const progressCircleRef = ref<SVGCircleElement | null>(null)
const visible = ref(false)
let rafId = 0
let activeScrollEl: HTMLElement | null = null
let pendingScrollTarget: EventTarget | null = null
let lastDashOffset = RING_CIRCUMFERENCE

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

function syncRingProgress(ratio: number) {
  const nextOffset = Number((RING_CIRCUMFERENCE * (1 - ratio)).toFixed(2))
  if (nextOffset === lastDashOffset) return
  lastDashOffset = nextOffset
  if (progressCircleRef.value) {
    progressCircleRef.value.style.strokeDashoffset = String(nextOffset)
  }
}

function isEligibleScrollContainer(el: EventTarget | null): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected) return false
  if (el === document.documentElement || el === document.body) return false
  if (el.closest('aside, nav, .pearl-sidebar, .pearl-nav-scroll, [role="navigation"]')) return false
  return el.clientWidth >= window.innerWidth * 0.45 &&
    el.clientHeight >= window.innerHeight * 0.45 &&
    el.scrollHeight - el.clientHeight > 120
}

function resolveScrollMetrics(): { top: number; max: number; target: HTMLElement | null } {
  const winTop = window.scrollY || document.documentElement.scrollTop || 0
  const docEl = document.documentElement
  const winMax = Math.max(0, docEl.scrollHeight - window.innerHeight)
  if (winTop > 0 || winMax >= 240) {
    return { top: winTop, max: winMax, target: null }
  }
  if (isEligibleScrollContainer(activeScrollEl)) {
    const max = Math.max(0, activeScrollEl.scrollHeight - activeScrollEl.clientHeight)
    if (max >= 240 && activeScrollEl.scrollTop > 0) {
      return { top: activeScrollEl.scrollTop, max, target: activeScrollEl }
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
    pendingScrollTarget = null
    if (visible.value) {
      preserveFocusBeforeHide()
      visible.value = false
    }
    return
  }
  const candidate = pendingScrollTarget
  pendingScrollTarget = null
  if (isEligibleScrollContainer(candidate)) {
    activeScrollEl = candidate
  }
  const { top, max } = resolveScrollMetrics()
  const nextVisible = max >= 240 && top > SHOW_THRESHOLD_PX
  if (!nextVisible && visible.value) {
    preserveFocusBeforeHide()
  }
  if (visible.value !== nextVisible) {
    visible.value = nextVisible
  }
  if (nextVisible) {
    syncRingProgress(max > 0 ? Math.min(1, Math.max(0, top / max)) : 0)
  }
}

function scheduleUpdate(event?: Event) {
  if (event && event.target) {
    pendingScrollTarget = event.target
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
    pendingScrollTarget = null
    if (visible.value) {
      preserveFocusBeforeHide()
      visible.value = false
    }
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
        ref="progressCircleRef"
        class="pearl-btt-progress"
        cx="21"
        cy="21"
        :r="RING_RADIUS"
        :stroke-dasharray="RING_CIRCUMFERENCE"
        :stroke-dashoffset="RING_CIRCUMFERENCE"
      />
    </svg>
    <ArrowUp :size="17" class="pearl-btt-icon" aria-hidden="true" />
  </button>
</template>

<style scoped>
.pearl-back-to-top {
  position: fixed;
  right: 8px;
  --return-inset: 14px;
  bottom: clamp(calc(var(--return-inset) + env(safe-area-inset-bottom)), var(--ai-troupe-clearance, 0px), 100dvh - 56px);
  z-index: 64;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--border, #222520) 76%, transparent);
  background: color-mix(in srgb, var(--surface, #ffffff) 96%, transparent);
  color: var(--text, #191c19);
  box-shadow: 0 10px 26px -10px rgba(15, 23, 42, 0.26), 0 2px 6px rgba(15, 23, 42, 0.08);
  contain: layout style;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transform: translateY(14px) scale(0.9);
  transition:
    visibility 0.24s,
    opacity 0.22s ease-out,
    transform 0.3s var(--craft-spring, cubic-bezier(0.22, 1.24, 0.36, 1)),
    background-color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.22s ease;
}

.pearl-back-to-top.is-visible {
  visibility: visible;
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0) scale(1);
}

.pearl-back-to-top:hover {
  transform: translateY(-2.5px) scale(1.05);
  border-color: color-mix(in srgb, var(--accent, #df4936) 52%, var(--border, #222520));
  background: var(--surface, #ffffff);
  box-shadow: 0 14px 28px -10px rgba(15, 23, 42, 0.32), 0 3px 8px rgba(15, 23, 42, 0.1);
}

.pearl-back-to-top:active {
  transform: translateY(0) scale(0.92);
  transition-duration: 0.08s;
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

:global(html[data-pearl-game-frame='1'] .pearl-back-to-top) {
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
