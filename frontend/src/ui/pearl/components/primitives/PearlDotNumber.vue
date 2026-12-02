<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

/**
 * 5x7 SVG dot-matrix number with deterministic per-dot diff stagger.
 * Overlapping dots stay anchored in place while changed coordinates animate over 380ms.
 */
const props = withDefaults(defineProps<{
  value?: string | number | null
  size?: 'sm' | 'md' | 'lg'
  tone?: 'default' | 'accent' | 'wallet' | 'danger'
  ariaLabel?: string
}>(), {
  value: '',
  size: 'md',
  tone: 'default',
  ariaLabel: undefined,
})

const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '.': ['00', '00', '00', '00', '00', '11', '11'],
  '+': ['000', '000', '010', '111', '010', '000', '000'],
  '-': ['0000', '0000', '0000', '1111', '0000', '0000', '0000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  '—': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
}

const displayText = computed(() => {
  if (props.value === null || props.value === undefined) return '—'
  if (typeof props.value === 'number') {
    return Number.isFinite(props.value) ? String(props.value) : '—'
  }
  const trimmed = String(props.value).trim()
  if (!trimmed || trimmed === 'NaN' || trimmed === 'Infinity' || trimmed === '-Infinity') return '—'
  return trimmed.toUpperCase()
})

const matrix = computed(() => {
  const chars = [...displayText.value]
  let offset = 0
  const spans: { char: string; colStart: number; width: number; rows: string[] }[] = []
  chars.forEach((ch, idx) => {
    const rows = GLYPHS[ch] ?? (ch === ',' ? ['00', '00', '00', '00', '00', '01', '10'] : GLYPHS[' '])
    const width = rows[0]?.length ?? 2
    spans.push({ char: ch, colStart: offset, width, rows })
    offset += width + (idx < chars.length - 1 ? 1 : 0)
  })
  const totalCols = Math.max(5, offset)
  const onSet = new Set<string>()
  for (const span of spans) {
    for (let r = 0; r < 7; r++) {
      const rowStr = span.rows[r] || ''
      for (let c = 0; c < span.width; c++) {
        if (rowStr[c] === '1') {
          onSet.add(`${r}-${span.colStart + c}`)
        }
      }
    }
  }
  return { totalCols, onSet }
})

const prevOnSet = ref<Set<string>>(new Set(matrix.value.onSet))
const changedKeys = ref<Set<string>>(new Set())
let settleTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => matrix.value.onSet,
  (nextSet) => {
    const diff = new Set<string>()
    for (const k of nextSet) {
      if (!prevOnSet.value.has(k)) diff.add(k)
    }
    for (const k of prevOnSet.value) {
      if (!nextSet.has(k)) diff.add(k)
    }
    changedKeys.value = diff
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      prevOnSet.value = new Set(nextSet)
      changedKeys.value = new Set()
    }, 580)
  },
)

onBeforeUnmount(() => {
  if (settleTimer) clearTimeout(settleTimer)
})

const dots = computed(() => {
  const cols = matrix.value.totalCols
  const onSet = matrix.value.onSet
  const diff = changedKeys.value
  const list: { key: string; cx: number; cy: number; on: boolean; delayMs: number }[] = []
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${r}-${c}`
      const isChanged = diff.has(key)
      list.push({
        key,
        cx: c + 0.5,
        cy: r + 0.5,
        on: onSet.has(key),
        delayMs: isChanged ? ((r * 17 + c * 31) % 7) * 28 : 0,
      })
    }
  }
  return list
})
</script>

<template>
  <span
    class="pearl-dot-number"
    :class="[`is-${size}`, `tone-${tone}`]"
    :title="ariaLabel || displayText"
  >
    <svg
      class="pearl-dot-svg"
      :viewBox="`0 0 ${matrix.totalCols} 7`"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle
        v-for="dot in dots"
        :key="dot.key"
        :cx="dot.cx"
        :cy="dot.cy"
        r="0.37"
        :class="dot.on ? 'is-on' : 'is-off'"
        :style="dot.delayMs ? { transitionDelay: `${dot.delayMs}ms` } : undefined"
      />
    </svg>
    <span class="sr-only">{{ displayText }}</span>
  </span>
</template>

<style scoped>
.pearl-dot-number {
  display: inline-flex;
  align-items: center;
  line-height: 1;
  color: var(--dot-color, var(--text));
  vertical-align: middle;
}
.pearl-dot-number.tone-accent { color: var(--dot-accent-color, var(--accent)); }
.pearl-dot-number.tone-wallet { color: var(--wallet-text, var(--text)); }
.pearl-dot-number.tone-danger { color: var(--danger, #d9384a); }
.pearl-dot-svg {
  display: block;
  width: auto;
  overflow: visible;
}
.pearl-dot-number.is-sm .pearl-dot-svg { height: 16px; }
.pearl-dot-number.is-md .pearl-dot-svg { height: 22px; }
.pearl-dot-number.is-lg .pearl-dot-svg { height: 30px; }
.pearl-dot-svg circle {
  transform-box: fill-box;
  transform-origin: center;
  transition: opacity 380ms ease, transform 380ms cubic-bezier(.16, 1, .3, 1);
}
.pearl-dot-svg circle.is-on {
  opacity: 1;
  transform: scale(1);
}
.pearl-dot-svg circle.is-off {
  opacity: 0.13;
  transform: scale(0.76);
}
@media (prefers-reduced-motion: reduce) {
  .pearl-dot-svg circle {
    transition: none;
    transition-delay: 0ms !important;
  }
}
</style>
