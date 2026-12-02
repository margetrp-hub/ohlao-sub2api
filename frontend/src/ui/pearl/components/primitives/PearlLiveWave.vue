<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref } from 'vue'
import { useDocumentVisibility, useElementVisibility, usePreferredReducedMotion } from '@vueuse/core'
const props = withDefaults(defineProps<{ value: number; running?: boolean; label: string }>(), { running: true })
const element = ref<SVGSVGElement | null>(null)
const visible = useElementVisibility(element)
const reduced = usePreferredReducedMotion()
const visibility = useDocumentVisibility()
const active = ref(true)
const hasTraffic = computed(() => Number.isFinite(props.value) && props.value > 0)
const moving = computed(() => hasTraffic.value && props.running && active.value && visible.value
  && visibility.value === 'visible' && reduced.value !== 'reduce')
onDeactivated(() => { active.value = false })
onActivated(() => { active.value = true })
// An activity cue, independent of the measured reading. Two repeated periods
// loop without per-frame Vue updates or invented historical samples.
const wave = 'M0 20 C8 20 12 12 20 12 S32 27 40 27 S52 8 60 8 S72 24 80 24 S92 15 100 15 S112 29 120 29 S132 10 140 10 S152 24 160 24 S172 14 180 14 S192 20 200 20 C208 20 212 12 220 12 S232 27 240 27 S252 8 260 8 S272 24 280 24 S292 15 300 15 S312 29 320 29 S332 10 340 10 S352 24 360 24 S372 14 380 14 S392 20 400 20'
</script>
<template>
  <svg ref="element" class="pearl-live-wave" :class="{ 'is-moving': moving }" viewBox="0 0 200 36" preserveAspectRatio="none" aria-hidden="true" data-mode="decorative" :data-state="moving ? 'moving' : 'paused'">
    <title>{{ label }} · 动态指示，非历史趋势</title>
    <path class="plw-baseline" d="M0 32H200" />
    <g v-if="hasTraffic" class="plw-rise"><path class="plw-flow" :d="wave" /></g>
    <path v-else-if="value === 0" class="plw-flat" d="M0 24H200" />
  </svg>
</template>
<style scoped>
.pearl-live-wave{display:block;width:100%;height:44px;overflow:hidden;color:var(--accent);contain:paint}
.plw-baseline{fill:none;stroke:var(--border);stroke-width:1;stroke-dasharray:2 4}
.plw-flow,.plw-flat{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.plw-flow{animation:plw-flow 9s linear infinite paused}
.plw-rise{transform-origin:100px 18px;animation:plw-rise 7s ease-in-out infinite alternate paused}
.is-moving .plw-flow,.is-moving .plw-rise{animation-play-state:running}
@keyframes plw-flow{to{transform:translateX(-200px)}}
@keyframes plw-rise{from{transform:translateY(1px) scaleY(.7);opacity:.7}to{transform:translateY(-1px) scaleY(1);opacity:1}}
@media(prefers-reduced-motion:reduce){.plw-flow,.plw-rise{animation:none}}
</style>
