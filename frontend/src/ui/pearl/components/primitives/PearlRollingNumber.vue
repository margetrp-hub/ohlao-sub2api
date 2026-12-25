<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useDocumentVisibility, usePreferredReducedMotion } from '@vueuse/core'

const props = withDefaults(defineProps<{ value: number; precision?: number; prefix?: string; duration?: number; align?: 'start' | 'end' | 'center' }>(), { precision: 0, prefix: '', duration: 420, align: 'start' })
type Glyph = { key: string; char: string; digit: number | null; from: number; to: number }
const reduced = usePreferredReducedMotion()
const visibility = useDocumentVisibility()
const active = ref(false)
const glyphs = ref<Glyph[]>([])
const formatter = computed(() => new Intl.NumberFormat('en-US', { minimumFractionDigits: props.precision, maximumFractionDigits: props.precision }))
const label = computed(() => Number.isFinite(props.value) ? props.prefix + formatter.value.format(props.value) : '—')
const reserve = ref('')
const tape = Array.from({ length: 30 }, (_, index) => index % 10)
const tapes = new Map<string, HTMLElement>()
const animations = new Map<string, Animation>()
let generation = 0
let lastValue = props.value
let lastLabel = ''

function stop() { generation++; animations.forEach(animation => animation.cancel()); animations.clear(); reserve.value = label.value }
const transform = (position: number) => `translateY(${-position * 1.1}em)`
async function update(initial = false) {
  const text = label.value
  if (!initial && text === lastLabel) return
  reserve.value = text.length >= lastLabel.length ? text : lastLabel
  const old = new Map(glyphs.value.filter(glyph => glyph.digit !== null).map(glyph => {
    const tape = tapes.get(glyph.key)
    let position = 10 + glyph.digit!
    if (tape && animations.has(glyph.key)) {
      const style = getComputedStyle(tape)
      position = -new DOMMatrixReadOnly(style.transform).m42 / (parseFloat(style.fontSize) * 1.1)
    }
    return [glyph.key, 10 + ((position % 10) + 10) % 10]
  }))
  stop()
  const current = generation
  const backwards = Number.isFinite(lastValue) && props.value < lastValue
  let digitIndex = 0
  glyphs.value = [...text].reverse().map((char, index) => {
    const digit = /[0-9]/.test(char) ? Number(char) : null
    const key = digit === null ? `c${index}` : `d${digitIndex++}`
    const from = old.get(key) ?? 10 + (initial ? 0 : digit ?? 0)
    let to = 10 + (digit ?? 0)
    if (backwards && to > from) to -= 10
    if (!backwards && to < from) to += 10
    return { key, char, digit, from, to }
  }).reverse()
  lastValue = props.value
  lastLabel = text
  await nextTick()
  if (current !== generation || !active.value || reduced.value === 'reduce' || visibility.value !== 'visible' || !Number.isFinite(props.value) || !Number.isFinite(props.duration) || props.duration <= 0) {
    reserve.value = text
    return
  }
  // The browser moves only the digit tapes. Vue renders once per real reading;
  // an interrupted reading resumes at the currently painted position above.
  let started = 0
  for (const glyph of glyphs.value) {
    const tape = tapes.get(glyph.key)
    if (!tape?.animate || glyph.digit === null || glyph.from === glyph.to) continue
    started++
    const animation = tape.animate([{ transform: transform(glyph.from) }, { transform: transform(glyph.to) }], { duration: props.duration, easing: 'cubic-bezier(.16,1.12,.3,1)' })
    animations.set(glyph.key, animation)
    animation.onfinish = () => {
      if (animations.get(glyph.key) === animation) animations.delete(glyph.key)
      if (current === generation && animations.size === 0) reserve.value = text
    }
  }
  if (started === 0) reserve.value = text
}
watch([label, () => props.duration], () => update())
watch([reduced, visibility], () => { if (reduced.value === 'reduce' || visibility.value !== 'visible') stop() })
onMounted(() => { active.value = true; update(true) })
onActivated(() => { active.value = true })
onDeactivated(() => { active.value = false; stop() })
onBeforeUnmount(stop)
</script>

<template>
  <span class="pearl-rolling-number" :data-align="align" :title="label" :aria-label="label" role="img" :style="{ '--prn-align': align }">
    <span class="prn-reserve" aria-hidden="true">{{ reserve }}</span>
    <span class="prn-content" aria-hidden="true">
      <template v-for="glyph in glyphs" :key="glyph.key">
        <span v-if="glyph.digit !== null" class="prn-window"><span :ref="element => { if (element) tapes.set(glyph.key, element as HTMLElement); else tapes.delete(glyph.key) }" class="prn-tape" :style="{ transform: transform(10 + glyph.digit) }"><span v-for="(digit, i) in tape" :key="i">{{ digit }}</span></span></span>
        <span v-else>{{ glyph.char }}</span>
      </template>
    </span>
  </span>
</template>

<style scoped>
.pearl-rolling-number{display:inline-grid;vertical-align:middle;font:inherit;line-height:1.1;letter-spacing:inherit;font-variant-numeric:tabular-nums;white-space:nowrap}
.prn-reserve,.prn-content{grid-area:1/1;justify-self:var(--prn-align,start)}.prn-reserve{visibility:hidden}.prn-content{display:inline-flex;align-items:center;line-height:1.1}
.prn-window{display:inline-block;width:1ch;height:1.1em;overflow:hidden}.prn-tape{display:flex;flex-direction:column}.prn-tape>span{display:block;flex:none;height:1.1em;line-height:1.1;text-align:center}
</style>
