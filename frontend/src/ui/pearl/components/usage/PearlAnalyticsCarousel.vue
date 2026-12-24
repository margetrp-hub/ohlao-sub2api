<script setup>
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight } from '@lucide/vue'

const props = defineProps({ modelValue: { type: Number, default: 0 }, pages: { type: Array, required: true }, label: { type: String, default: '分析' } })
const emit = defineEmits(['update:modelValue'])
const viewport = ref(null)
const dragging = ref(false)
const offset = ref(0)
const direction = ref(1)
const reduced = ref(false)
const index = computed(() => Math.max(0, Math.min(props.pages.length - 1, props.modelValue)))
const page = computed(() => props.pages[index.value])
let gesture = null
let motionQuery = null

function cancel() {
  const current = gesture
  gesture = null
  dragging.value = false
  offset.value = 0
  if (current?.element.hasPointerCapture?.(current.id)) current.element.releasePointerCapture(current.id)
}
function goTo(value) {
  const next = Math.max(0, Math.min(props.pages.length - 1, value))
  cancel()
  if (next === index.value) return
  direction.value = next > index.value ? 1 : -1
  emit('update:modelValue', next)
}
// idle -> tracking -> horizontal drag -> release. Cancel restores the same page.
function pointerDown(event) {
  if (gesture || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
  if (event.target.closest('button,a,input,select,textarea')) return
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, started: performance.now(), element: event.currentTarget }
  try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* Browser-owned scrolling may already cancel this pointer. */ }
}
function pointerMove(event) {
  if (!gesture || event.pointerId !== gesture.id) return
  const dx = event.clientX - gesture.x
  const dy = event.clientY - gesture.y
  if (!dragging.value) {
    if (Math.abs(dy) > 18 && Math.abs(dy) > Math.abs(dx)) { cancel(); return }
    if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(dy) * 1.15) return
    dragging.value = true
  }
  if (event.cancelable) event.preventDefault()
  const edge = (index.value === 0 && dx > 0) || (index.value === props.pages.length - 1 && dx < 0)
  const width = viewport.value?.clientWidth || 300
  offset.value = reduced.value ? 0 : Math.max(-width * .45, Math.min(width * .45, dx * (edge ? .2 : .75)))
}
function pointerUp(event) {
  if (!gesture || event.pointerId !== gesture.id) return
  const dx = event.clientX - gesture.x
  const elapsed = Math.max(1, performance.now() - gesture.started)
  const threshold = Math.min(64, (viewport.value?.clientWidth || 300) * .18)
  const turn = dragging.value && (Math.abs(dx) >= threshold || (Math.abs(dx) > 24 && Math.abs(dx) / elapsed > .45))
  cancel()
  if (turn) goTo(index.value + (dx < 0 ? 1 : -1))
}
function keydown(event) {
  if (event.key === 'Escape' && gesture) { event.preventDefault(); cancel(); return }
  if (event.target.closest('button,input,select,textarea')) return
  const target = { ArrowRight: index.value + 1, ArrowLeft: index.value - 1, Home: 0, End: props.pages.length - 1 }[event.key]
  if (target !== undefined) { event.preventDefault(); goTo(target) }
}
function escape(event) { if (event.key === 'Escape' && gesture) cancel() }
function updateMotion() { reduced.value = motionQuery.matches; if (reduced.value) cancel() }
watch(() => props.modelValue, cancel)
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  updateMotion()
  motionQuery.addEventListener('change', updateMotion)
  document.addEventListener('keydown', escape)
})
onDeactivated(cancel)
onBeforeUnmount(() => { cancel(); motionQuery?.removeEventListener('change', updateMotion); document.removeEventListener('keydown', escape) })
</script>

<template>
  <section class="analytics-carousel" :aria-label="label">
    <div class="carousel-toolbar">
      <div :key="page.id" class="carousel-heading text-reveal"><component :is="page.icon" :size="15" aria-hidden="true" /><h3 :title="page.title" aria-live="polite" aria-atomic="true">{{ page.title }}</h3><span v-if="pages.length > 1" class="carousel-page-number">{{ index + 1 }}<span>/</span>{{ pages.length }}</span></div>
      <div class="carousel-actions"><slot name="actions" /><div v-if="pages.length > 1" class="page-arrows" role="group" :aria-label="`${label}翻页`"><button class="pearl-icon-button" type="button" :aria-label="`上一张${label}`" :disabled="index === 0" @click="goTo(index - 1)"><ArrowLeft :size="14" /></button><button class="pearl-icon-button" type="button" :aria-label="`下一张${label}`" :disabled="index === pages.length - 1" @click="goTo(index + 1)"><ArrowRight :size="14" /></button></div></div>
    </div>
    <div ref="viewport" class="carousel-viewport" :class="{ 'is-dragging': dragging }" tabindex="0" role="group" aria-roledescription="轮播图" :aria-label="`${page.title}，第 ${index + 1} 张，共 ${pages.length} 张。左右方向键翻页。`" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="cancel" @lostpointercapture="cancel" @keydown="keydown">
      <div class="carousel-drag-surface" :style="{ transform: `translateX(${offset}px)` }"><div :key="page.id" class="carousel-slide" :class="{ 'slide-reverse': direction < 0 }"><slot :page="page" /></div></div>
    </div>
    <div v-if="pages.length > 1" class="carousel-footer"><div class="page-indicators" role="group" :aria-label="`选择${label}页`"><button v-for="(item, itemIndex) in pages" :key="item.id" type="button" :aria-label="item.title" :aria-current="index === itemIndex ? 'true' : undefined" :title="item.title" @click="goTo(itemIndex)"><span /></button></div></div>
  </section>
</template>

<style scoped>
.analytics-carousel{container-type:inline-size;container-name:analytics-carousel;min-width:0}
.carousel-toolbar{display:flex;align-items:center;justify-content:space-between;gap:var(--space-3,12px);padding-bottom:10px;min-height:36px}.carousel-heading{display:flex;align-items:center;gap:var(--space-2,8px);min-width:0;flex:1}.carousel-heading>svg{color:var(--accent);flex:none}.carousel-heading h3{min-width:0;font-size:13.5px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.carousel-page-number{flex:none;font-variant-numeric:tabular-nums;font-size:11.5px;color:var(--muted);margin-left:2px;white-space:nowrap}.carousel-page-number>span{opacity:.5;margin:0 3px}.carousel-actions{display:flex;align-items:center;gap:var(--space-3,12px);flex:none}.page-arrows{display:flex;align-items:center;gap:2px}
.carousel-viewport{touch-action:pan-y;cursor:grab;position:relative;min-width:0;border-radius:7px;outline-offset:2px;overflow:clip}.carousel-viewport:focus-visible{outline:2px solid var(--accent)}.carousel-viewport.is-dragging{cursor:grabbing;user-select:none}.carousel-drag-surface{transition:transform 180ms cubic-bezier(.16,1,.3,1)}.is-dragging .carousel-drag-surface{transition:none}.carousel-slide{height:var(--analytics-content-height,220px);min-width:0;animation:analytics-enter 190ms cubic-bezier(.16,1,.3,1);--enter-x:12px}.carousel-slide.slide-reverse{--enter-x:-12px}
.carousel-footer{display:flex;align-items:center;justify-content:flex-end;gap:var(--space-3,12px);min-height:var(--analytics-footer-height,26px);padding-top:6px}.page-indicators{display:flex;align-items:center;gap:0;flex:none}.page-indicators button{border:0;background:transparent;padding:0;width:22px;height:25px;display:grid;place-items:center}.page-indicators span{width:4px;height:4px;border-radius:5px;background:var(--border);transition:width 160ms,background-color 160ms}.page-indicators [aria-current=true] span{width:14px;background:var(--accent)}.text-reveal{animation:analytics-text 180ms cubic-bezier(.16,1,.3,1)}
@keyframes analytics-enter{from{opacity:.45;transform:translateX(var(--enter-x))}to{opacity:1;transform:translateX(0)}}@keyframes analytics-text{from{opacity:.35;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
@container analytics-carousel (max-width:430px){.carousel-page-number{display:none}.carousel-actions{gap:8px}}
@container analytics-carousel (max-width:330px){.carousel-heading{gap:6px}.carousel-heading>svg{display:none}.carousel-actions{gap:6px}.carousel-toolbar{gap:7px}.carousel-footer{gap:8px}.carousel-footer p{font-size:12px}}
@media(prefers-reduced-motion:reduce){.carousel-slide,.text-reveal{animation:none}.carousel-drag-surface,.page-indicators span{transition:none}}
</style>
