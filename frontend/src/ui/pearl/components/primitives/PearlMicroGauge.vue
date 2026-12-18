<script setup lang="ts">
import { computed, ref } from 'vue'
import { useVisibleMotion } from '@/ui/pearl/composables/useVisibleMotion'

const element = ref<HTMLElement | null>(null)
const visible = useVisibleMotion(element)

/**
 * Hardware-inspired minimal SVG micro visualization primitive:
 * - mode="spectrum": 16x5 dot-matrix level bars derived from trend series
 * - mode="ruler": 24 vertical tick ruler with active progress and ideal marker
 */
const props = withDefaults(defineProps<{
  mode: 'spectrum' | 'ruler'
  values?: number[]
  ratio?: number
  idealRatio?: number
  label?: string
  tone?: 'accent' | 'wallet' | 'neutral'
}>(), {
  values: () => [],
  ratio: 0,
  idealRatio: 0.72,
  label: '',
  tone: 'accent',
})

const samples = computed(() => props.values.filter(v => Number.isFinite(v) && v >= 0))
const spectrumColumns = computed(() => {
  const cols = 16
  const rows = 5
  const src = samples.value
  const max = Math.max(...src, 1e-9)
  const dots: { key: string; col: number; cx: number; cy: number; state: 'peak' | 'on' | 'off' }[] = []
  for (let c = 0; c < cols; c++) {
    const value = src[Math.floor((c / cols) * src.length)] ?? 0
    const h = value > 0 ? Math.max(1, Math.round(value / max * rows)) : 0
    for (let r = 0; r < rows; r++) {
      const levelFromBottom = rows - r
      const active = levelFromBottom <= h
      const isPeak = active && levelFromBottom === h
      dots.push({
        key: `${c}-${r}`,
        col: c,
        cx: c * 2.2 + 1,
        cy: r * 1.9 + 1,
        state: isPeak ? 'peak' : active ? 'on' : 'off',
      })
    }
  }
  return dots
})

const clampedRatio = computed(() => {
  const v = Number.isFinite(props.ratio) ? Number(props.ratio) : 0
  return Math.max(0, Math.min(1, v))
})

const moving = computed(() => visible.value && (props.mode === 'ruler'
  ? clampedRatio.value > 0
  : samples.value.some(value => value > 0)))

const rulerTicks = computed(() => {
  const count = 24
  const activeLimit = Math.round(clampedRatio.value * count)
  const idealIdx = Math.max(1, Math.min(count - 2, Math.round(props.idealRatio * (count - 1))))
  return Array.from({ length: count }, (_, idx) => ({
    idx,
    x: idx * 4.2 + 2,
    active: idx < activeLimit,
    ideal: clampedRatio.value > 0 && idx === idealIdx,
  }))
})
</script>

<template>
  <div
    ref="element"
    class="pearl-micro-gauge"
    :class="[`tone-${tone}`, `mode-${mode}`, { 'is-moving': moving }]"
    aria-hidden="true"
  >
    <svg
      v-if="mode === 'spectrum'"
      class="gauge-svg gauge-spectrum"
      viewBox="0 0 35.6 10.6"
      preserveAspectRatio="none"
    >
      <circle
        v-for="d in spectrumColumns"
        :key="d.key"
        :cx="d.cx"
        :cy="d.cy"
        r="0.56"
        :class="`dot-${d.state}`"
        :style="d.state === 'peak' ? { '--phase': `${d.col * 80}ms` } : undefined"
      />
    </svg>
    <svg
      v-else
      class="gauge-svg gauge-ruler"
      viewBox="0 0 100.8 14"
      preserveAspectRatio="none"
    >
      <line
        v-for="t in rulerTicks"
        :key="t.idx"
        :x1="t.x"
        :x2="t.x"
        :y1="t.ideal ? 1.5 : 4"
        :y2="t.ideal ? 12.5 : 10.5"
        :class="{ 'is-active': t.active, 'is-ideal': t.ideal }"
        :style="{ '--phase': `${t.idx * 16}ms` }"
      />
      <circle
        v-for="t in rulerTicks.filter(item => item.ideal)"
        :key="`dot-${t.idx}`"
        :cx="t.x"
        cy="1.5"
        r="1.15"
        class="ideal-beacon"
      />
    </svg>
    <span v-if="label" class="gauge-label">{{ label }}</span>
  </div>
</template>

<style scoped>
.pearl-micro-gauge {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: var(--gauge-color, var(--accent));
}
.pearl-micro-gauge.tone-neutral { color: var(--muted); }
.pearl-micro-gauge.tone-wallet { color: var(--wallet-text, var(--accent)); }
.gauge-svg {
  display: block;
  flex: 1;
  min-width: 0;
  height: 22px;
}
.gauge-spectrum circle {
  fill: currentColor;
  transition: opacity 280ms ease;
}
.gauge-spectrum circle.dot-off { opacity: 0.11; }
.gauge-spectrum circle.dot-on { opacity: 0.56; }
.gauge-spectrum circle.dot-peak { opacity: 0.96; }
.gauge-ruler line {
  stroke: currentColor;
  stroke-width: 1.45;
  stroke-linecap: round;
  opacity: 0.16;
  transition: opacity 200ms ease var(--phase), stroke-width 160ms ease;
}
.gauge-ruler line.is-active { opacity: 0.82; }
.gauge-ruler line.is-ideal { opacity: 0.95; stroke-width: 1.85; }
.gauge-ruler .ideal-beacon { fill: currentColor; opacity: 0.95; }
.gauge-label {
  flex: none;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 12px;
  letter-spacing: .08em;
  color: var(--muted);
  white-space: nowrap;
}
/* Only the highlights breathe. Column heights and lit ticks always reflect the samples. */
@media (prefers-reduced-motion: no-preference) {
  .is-moving .dot-peak {
    transform-box: fill-box;
    transform-origin: center;
    animation: peak-wave 3.6s ease-in-out var(--phase) infinite;
  }
  .is-moving .gauge-ruler line {
    transform-origin: center;
    animation: tick-in 340ms var(--craft-spring, ease-out) var(--phase) backwards;
  }
  .is-moving .ideal-beacon {
    transform-box: fill-box;
    transform-origin: center;
    animation: beacon 2.4s ease-in-out infinite;
  }
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .gauge-ruler:hover line.is-active { stroke-width: 1.85; opacity: 1; }
  .gauge-spectrum:hover .dot-on { opacity: .82; }
}
@keyframes peak-wave {
  0%, 30%, 100% { transform: scaleY(1); opacity: .86; }
  12% { transform: scaleY(1.65); opacity: 1; }
}
@keyframes tick-in { from { transform: scaleY(.25); } }
@keyframes beacon { 50% { transform: scale(1.28); opacity: .5; } }
@media (prefers-reduced-motion: reduce) {
  .gauge-spectrum circle,
  .gauge-ruler line { transition: none; }
}
</style>
