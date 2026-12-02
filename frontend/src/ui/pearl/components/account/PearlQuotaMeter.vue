<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ label: string; used?: number; limit?: number | null; reset?: string }>()
const ratio = computed(() => Number.isFinite(props.used) && Number.isFinite(props.limit) && Number(props.limit) > 0 ? Number(props.used) / Number(props.limit) * 100 : null)
const color = computed(() => ratio.value !== null && ratio.value >= 90 ? 'var(--danger,#b42318)' : ratio.value !== null && ratio.value >= 70 ? 'var(--warning,#a77018)' : 'var(--accent,#4c8198)')
const radius = 22
const circumference = 2 * Math.PI * radius
const clampedRatio = computed(() => (ratio.value === null ? 0 : Math.min(100, Math.max(0, ratio.value))))
const dashOffset = computed(() => circumference * (1 - clampedRatio.value / 100))
const money = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? `$${value.toFixed(2)}` : '—'
</script>
<template>
  <div class="pearl-quota-meter">
    <div class="pearl-quota-ring" aria-hidden="true" :style="{ '--quota-color': color }">
      <svg class="pearl-quota-svg" viewBox="0 0 56 56">
        <circle class="pearl-quota-track" cx="28" cy="28" :r="radius" fill="none" stroke-width="3.2" />
        <circle
          v-if="ratio !== null"
          class="pearl-quota-arc"
          cx="28"
          cy="28"
          :r="radius"
          fill="none"
          stroke-width="3.2"
          stroke-linecap="round"
          :stroke="color"
          :stroke-dasharray="circumference"
          :stroke-dashoffset="dashOffset"
          transform="rotate(-90 28 28)"
        />
      </svg>
      <span>{{ ratio === null ? '—' : `${Math.round(ratio)}%` }}</span>
    </div>
    <div class="pearl-quota-copy"><span>{{ label }}</span><strong>{{ money(used) }}<small> / {{ money(limit) }}</small></strong><p v-if="reset">{{ reset }}</p></div>
  </div>
</template>
