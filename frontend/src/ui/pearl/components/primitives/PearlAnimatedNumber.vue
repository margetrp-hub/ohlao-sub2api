<script>
// Keep formatter construction off the animation frame path shared by dense tables.
const integerFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const compactFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const significantFormatter = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 })
const exactFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 })
</script>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
const compactNumber = value => {
  if (!Number.isFinite(value)) return '—'
  for (const [scale, unit] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (Math.abs(value) >= scale) return `${compactFormatter.format(value / scale)}${unit}`
  }
  return integerFormatter.format(value)
}

const props = defineProps({ value: { type: Number, required: true }, precision: { type: Number, default: 0 }, compact: Boolean, scientific: Boolean, duration: { type: Number, default: 900 }, prefix: { type: String, default: '' }, suffix: { type: String, default: '' } })
const displayed = ref(0)
const previous = ref(props.value)
const digits = computed(() => Math.max(0, Math.min(12, Math.trunc(props.precision) || 0)))
const numberFormatter = computed(() => new Intl.NumberFormat('en-US', {
  notation: props.scientific ? 'scientific' : 'standard',
  minimumFractionDigits: digits.value,
  maximumFractionDigits: digits.value,
}))
let frame = 0
let active = false
let disposed = false
let motionQuery = null
let presented = false

function format(value) {
  if (!Number.isFinite(value)) return '—'
  return props.compact ? compactNumber(value) : numberFormatter.value.format(value)
}
function parts(value) {
  const formatted = format(value)
  if (props.scientific && formatted.includes('E')) {
    const [mantissa, exponent] = formatted.split('E')
    const [integer, fraction] = mantissa.split('.')
    const power = exponent.replace(/[-0-9]/g, digit => digit === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)])
    return { integer, fraction: fraction ? `.${fraction}` : '', unit: `\u202f×\u202f10${power}` }
  }
  const match = formatted.match(/^(-?[\d,]+)(?:\.(\d+))?([KMB]?)$/)
  return match ? { integer: match[1], fraction: match[2] ? `.${match[2]}` : '', unit: match[3] || '' } : { integer: formatted, fraction: '', unit: '' }
}
const visibleParts = computed(() => parts(displayed.value))
const reserveParts = computed(() => {
  const values = [previous.value, props.value]
  if (props.compact) {
    const magnitude = Math.max(Math.abs(previous.value) || 0, Math.abs(props.value) || 0)
    const sign = previous.value < 0 || props.value < 0 ? -1 : 1
    // A compact intermediate such as 9.99K can be wider than the final 1M.
    for (const scale of [1e3, 1e6, 1e9]) if (magnitude >= scale) values.push(sign * 1.11 * scale)
  }
  return values.map(parts)
})
const exactText = computed(() => {
  if (!Number.isFinite(props.value)) return '—'
  const amount = props.scientific ? significantFormatter.format(props.value) : exactFormatter.format(props.value)
  return `${props.prefix}${amount}${props.suffix}`
})

function stop() { cancelAnimationFrame(frame); frame = 0 }
function settle() { stop(); displayed.value = props.value }
function animate(fromZero = false) {
  stop()
  const target = props.value
  const duration = Number.isFinite(props.duration) ? Math.max(0, props.duration) : 0
  if (!active || disposed || document.hidden || motionQuery?.matches || !Number.isFinite(target) || duration === 0) { displayed.value = target; return }
  const initial = fromZero || !Number.isFinite(displayed.value) ? 0 : displayed.value
  previous.value = fromZero ? target : displayed.value
  displayed.value = initial
  if (initial === target) return
  // Count visible frame time, not work spent mounting the table/charts. A late
  // frame must not skip most of the count or paint a negative initial value.
  let lastFrame = null
  let elapsed = 0
  const tick = now => {
    if (!active || disposed) return
    if (lastFrame !== null) elapsed += Math.max(0, Math.min(32, now - lastFrame))
    lastFrame = now
    const progress = Math.min(1, elapsed / duration)
    const eased = progress * progress * (3 - 2 * progress)
    displayed.value = initial + (target - initial) * eased
    frame = progress < 1 ? requestAnimationFrame(tick) : 0
    if (progress === 1) displayed.value = target
  }
  frame = requestAnimationFrame(tick)
}
function motionChanged() { if (motionQuery?.matches) settle() }
function visibilityChanged() { if (document.hidden) settle() }
function activate() {
  if (active || disposed || !motionQuery) return
  active = true
  motionQuery.addEventListener('change', motionChanged)
  document.addEventListener('visibilitychange', visibilityChanged)
  if (presented) settle()
  else { presented = true; animate(true) }
}
function deactivate() { active = false; stop(); motionQuery?.removeEventListener('change', motionChanged); document.removeEventListener('visibilitychange', visibilityChanged) }
watch([() => props.value, () => props.duration], () => animate())
onMounted(() => { motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); activate() })
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(() => { disposed = true; deactivate() })
</script>

<template>
  <span class="animated-number" :title="exactText">
    <span v-for="(part, index) in reserveParts" :key="index" class="animated-number-reserve" aria-hidden="true"><span v-if="prefix && Number.isFinite(value)" class="animated-number-prefix">{{ prefix }}</span>{{ part.integer }}<span class="animated-number-fraction">{{ part.fraction }}</span>{{ part.unit }}<span v-if="suffix && Number.isFinite(value)" class="animated-number-suffix">{{ suffix }}</span></span>
    <span class="animated-number-content" aria-hidden="true"><span v-if="prefix && Number.isFinite(value)" class="animated-number-prefix">{{ prefix }}</span>{{ visibleParts.integer }}<span class="animated-number-fraction">{{ visibleParts.fraction }}</span>{{ visibleParts.unit }}<span v-if="suffix && Number.isFinite(value)" class="animated-number-suffix">{{ suffix }}</span></span>
    <span class="animated-number-accessible">{{ exactText }}</span>
  </span>
</template>

<style scoped>
.animated-number{display:inline-grid;grid-template-columns:max-content;vertical-align:baseline;font:inherit;letter-spacing:inherit;line-height:inherit;font-variant-numeric:tabular-nums;white-space:nowrap}
.animated-number-reserve,.animated-number-content{grid-area:1/1;justify-self:end;font:inherit;letter-spacing:inherit;line-height:inherit}.animated-number-reserve{visibility:hidden;pointer-events:none}
.animated-number-prefix,.animated-number-fraction,.animated-number-suffix{font:inherit;letter-spacing:inherit;line-height:inherit}
.animated-number-accessible{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
</style>
