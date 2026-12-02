<script setup lang="ts">
import { computed } from 'vue'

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

const spectrumColumns = computed(() => {
  const cols = 16
  const rows = 5
  const src = (props.values ?? []).filter(v => Number.isFinite(v) && v >= 0)
  const heights: number[] = []
  if (src.length === 0) {
    // Calm baseline curve when no trend series is present yet
    const fallback = [1, 1, 2, 1, 2, 3, 2, 2, 3, 4, 3, 2, 3, 2, 2, 1]
    for (let c = 0; c < cols; c++) heights.push(fallback[c])
  } else {
    const max = Math.max(...src, 1e-9)
    for (let c = 0; c < cols; c++) {
      const idx = Math.min(src.length - 1, Math.floor((c / cols) * src.length))
      const norm = Math.max(0, Math.min(1, src[idx] / max))
      heights.push(Math.max(1, Math.round(norm * rows)))
    }
  }
  const dots: { key: string; cx: number; cy: number; state: 'peak' | 'on' | 'off' }[] = []
  for (let c = 0; c < cols; c++) {
    const h = heights[c]
    for (let r = 0; r < rows; r++) {
      const levelFromBottom = rows - r
      const active = levelFromBottom <= h
      const isPeak = active && levelFromBottom === h
      dots.push({
        key: `${c}-${r}`,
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

const rulerTicks = computed(() => {
  const count = 24
  const activeLimit = Math.round(clampedRatio.value * count)
  const idealIdx = Math.max(1, Math.min(count - 2, Math.round(props.idealRatio * (count - 1))))
  return Array.from({ length: count }, (_, idx) => ({
    idx,
    x: idx * 4.2 + 2,
    active: idx < activeLimit,
    ideal: idx === idealIdx,
  }))
})
</script>

<template>
  <div class="pearl-micro-gauge" :class="[`tone-${tone}`, `mode-${mode}`]" aria-hidden="true">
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
  transition: opacity 280ms ease;
}
.gauge-ruler line.is-active { opacity: 0.82; }
.gauge-ruler line.is-ideal { opacity: 0.95; stroke-width: 1.85; }
.gauge-ruler .ideal-beacon { fill: currentColor; opacity: 0.95; }
.gauge-label {
  flex: none;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 9.5px;
  letter-spacing: .08em;
  color: var(--muted);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .gauge-spectrum circle,
  .gauge-ruler line { transition: none; }
}
</style>
