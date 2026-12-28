<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowUp } from '@lucide/vue'

const SHOW_THRESHOLD_PX = 300
const RING_RADIUS = 19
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
const launching = ref(false)
let rafId = 0
let launchTimer = 0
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
  if (!prefersReduced) {
    launching.value = true
    if (launchTimer) window.clearTimeout(launchTimer)
    launchTimer = window.setTimeout(() => {
      launchTimer = 0
      launching.value = false
    }, 460)
  }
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
  if (launchTimer) window.clearTimeout(launchTimer)
})
</script>

<template>
  <button
    v-if="!suppressed"
    ref="btnRef"
    type="button"
    class="pearl-back-to-top ui-circle"
    data-ui-shape="circle"
    :class="{ 'is-visible': visible, 'is-launching': launching }"
    :aria-label="isEn ? 'Back to top' : '返回顶部'"
    :title="isEn ? 'Back to top' : '返回顶部'"
    :aria-hidden="!visible || undefined"
    :tabindex="visible ? 0 : -1"
    @click="scrollToTop"
  >
    <svg class="pearl-btt-ring" viewBox="0 0 44 44" aria-hidden="true">
      <circle class="pearl-btt-track" cx="22" cy="22" :r="RING_RADIUS" />
      <circle
        ref="progressCircleRef"
        class="pearl-btt-progress"
        cx="22"
        cy="22"
        :r="RING_RADIUS"
        :stroke-dasharray="RING_CIRCUMFERENCE"
        :stroke-dashoffset="RING_CIRCUMFERENCE"
      />
    </svg>
    <span class="pearl-btt-arrows" aria-hidden="true">
      <ArrowUp :size="17" class="pearl-btt-icon" />
      <ArrowUp :size="17" class="pearl-btt-icon is-relay" />
    </span>
  </button>
</template>

<style scoped>
@keyframes pearl-btt-halo {
  0% {
    opacity: 0.56;
    transform: scale(0.96);
  }
  100% {
    opacity: 0;
    transform: scale(1.42);
  }
}

.pearl-back-to-top {
  position: fixed;
  right: 12px;
  --return-inset: 16px;
  bottom: clamp(calc(var(--return-inset) + env(safe-area-inset-bottom)), var(--ai-troupe-clearance, 0px), 100dvh - 56px);
  z-index: 64;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 9999px !important;
  border: 1px solid var(--ui-btn-border, color-mix(in srgb, var(--border, #222520) 82%, transparent));
  background: var(--ui-btn-bg, color-mix(in srgb, var(--surface, #ffffff) 96%, transparent));
  color: var(--text, #191c19);
  box-shadow: var(--ui-btn-shadow, 0 10px 26px -10px color-mix(in srgb, var(--text, #191c19) 24%, transparent), 0 2px 6px color-mix(in srgb, var(--text, #191c19) 8%, transparent));
  overflow: visible;
  contain: layout style;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
  transform: translate3d(0, 14px, 0) scale(0.78);
  filter: blur(4px);
  transition:
    visibility 220ms,
    opacity 220ms var(--ui-ease-out-soft, ease-out),
    filter 220ms var(--ui-ease-out-soft, ease-out),
    transform 340ms var(--craft-spring, cubic-bezier(0.22, 1.32, 0.36, 1)),
    background-color 180ms ease,
    border-color 180ms ease,
    box-shadow 220ms ease;
}

.pearl-back-to-top::before {
  content: '';
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  border: 1.5px solid color-mix(in srgb, var(--accent, #df4936) 64%, transparent);
  opacity: 0;
  pointer-events: none;
}

.pearl-back-to-top::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: var(--ui-btn-sheen, linear-gradient(118deg, transparent 28%, rgba(255, 255, 255, 0.45) 50%, transparent 72%)) no-repeat;
  background-size: 260% 100%;
  background-position: 140% 0;
  opacity: 0;
  transition: background-position 520ms var(--ui-ease-out-soft, ease-out), opacity 180ms ease;
}

.pearl-back-to-top.is-visible {
  visibility: visible;
  opacity: 1;
  pointer-events: auto;
  transform: translate3d(0, 0, 0) scale(1);
  filter: blur(0);
}

.pearl-back-to-top.is-launching::before {
  animation: pearl-btt-halo 460ms var(--ui-ease-out-soft, ease-out) forwards;
}

@media (hover: hover) and (pointer: fine) {
  .pearl-back-to-top.is-visible:hover {
    transform: translate3d(0, -3px, 0) scale(1.06);
    border-color: color-mix(in srgb, var(--accent, #df4936) 52%, var(--border, #222520));
    background: var(--ui-btn-bg-hover, var(--surface, #ffffff));
    box-shadow:
      var(--ui-btn-shadow-hover, 0 14px 28px -10px color-mix(in srgb, var(--text, #191c19) 26%, transparent)),
      0 10px 24px -10px color-mix(in srgb, var(--accent, #df4936) 34%, transparent);
  }

  .pearl-back-to-top.is-visible:hover::after {
    opacity: 1;
    background-position: -40% 0;
  }

  .pearl-back-to-top.is-visible:hover .pearl-btt-progress {
    filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent, #df4936) 48%, transparent));
  }

  .pearl-back-to-top.is-visible:hover .pearl-btt-icon:not(.is-relay) {
    transform: translate3d(0, -125%, 0);
    opacity: 0;
  }

  .pearl-back-to-top.is-visible:hover .pearl-btt-icon.is-relay {
    transform: translate3d(0, 0, 0);
    opacity: 1;
  }
}

.pearl-back-to-top.is-visible:active {
  transform: translate3d(0, 0, 0) scale(0.91);
  transition-duration: 90ms;
}

.pearl-back-to-top.is-launching .pearl-btt-icon {
  transform: translate3d(0, -150%, 0);
  opacity: 0;
  transition-duration: 240ms;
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
  transition: stroke-dashoffset 140ms var(--ui-ease-out-soft, ease-out), filter 200ms ease;
}

.pearl-btt-arrows {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  overflow: hidden;
}

.pearl-btt-icon {
  grid-area: 1 / 1;
  transition:
    transform 340ms var(--craft-spring, cubic-bezier(0.22, 1.24, 0.36, 1)),
    opacity 220ms var(--ui-ease-out-soft, ease-out),
    color 180ms ease;
}

.pearl-btt-icon.is-relay {
  color: var(--accent, #df4936);
  transform: translate3d(0, 125%, 0);
  opacity: 0;
}

:global(html[data-pearl-game-frame='1'] .pearl-back-to-top) {
  display: none;
}

@media (max-width: 640px) {
  .pearl-back-to-top {
    right: 14px;
    --return-inset: 18px;
    width: 44px;
    height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pearl-back-to-top,
  .pearl-back-to-top::before,
  .pearl-back-to-top::after,
  .pearl-btt-progress,
  .pearl-btt-icon {
    transition: none;
    animation: none;
    filter: none;
  }
}
</style>
