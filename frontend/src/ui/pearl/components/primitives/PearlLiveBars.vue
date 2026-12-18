<template>
  <span ref="element" class="pearl-live-bars" :class="{ 'is-moving': moving }" :data-tone="tone" :data-speed="speed" aria-hidden="true">
    <i
      v-for="idx in bars"
      :key="idx"
      class="pearl-live-bar"
      :style="{
        '--bar-h': `${BAR_HEIGHTS[(idx - 1) % BAR_HEIGHTS.length]}px`,
        '--bar-delay': `${((idx - 1) * -0.16).toFixed(2)}s`,
        '--bar-dur': `${BASE_DURATION + ((idx - 1) % 3) * 0.18}s`,
      }"
    />
  </span>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useVisibleMotion } from '@/ui/pearl/composables/useVisibleMotion'

const element = ref<HTMLElement | null>(null)
const moving = useVisibleMotion(element)

const props = withDefaults(
  defineProps<{
    bars?: number
    tone?: 'accent' | 'success' | 'warning' | 'wallet'
    speed?: 'calm' | 'normal' | 'fast'
  }>(),
  {
    bars: 5,
    tone: 'accent',
    speed: 'normal',
  }
)

const BAR_HEIGHTS = [9, 14, 7, 15, 11, 13, 8]
const BASE_DURATION = computed(() => (props.speed === 'fast' ? 0.78 : props.speed === 'calm' ? 1.55 : 1.12))
</script>

<style scoped>
.pearl-live-bars {
  display: inline-flex;
  align-items: flex-end;
  gap: 2.5px;
  height: 16px;
  padding: 2px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
  flex: none;
}
.pearl-live-bars[data-tone='success'] {
  background: var(--success-soft, color-mix(in srgb, var(--success) 12%, transparent));
  color: var(--success, #28785f);
}
.pearl-live-bars[data-tone='warning'] {
  background: var(--warning-soft, color-mix(in srgb, var(--warning) 12%, transparent));
  color: var(--warning, #d97706);
}
.pearl-live-bars[data-tone='wallet'] {
  background: color-mix(in srgb, var(--wallet-text, #fff) 10%, transparent);
  color: var(--wallet-text, #fff);
}
.pearl-live-bar {
  display: block;
  width: 2.5px;
  height: var(--bar-h, 12px);
  border-radius: 999px;
  background: linear-gradient(180deg, currentColor, color-mix(in srgb, currentColor 38%, transparent));
  transform-origin: bottom center;
  animation: pearl-live-bar-dance var(--bar-dur, 1.15s) ease-in-out var(--bar-delay, 0s) infinite paused;
}
.is-moving .pearl-live-bar {
  animation-play-state: running;
}
@keyframes pearl-live-bar-dance {
  0%, 100% { transform: scaleY(0.32); opacity: 0.52; }
  50% { transform: scaleY(1); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .pearl-live-bar {
    animation: none;
    transform: scaleY(0.72);
    opacity: 0.78;
  }
}
</style>
