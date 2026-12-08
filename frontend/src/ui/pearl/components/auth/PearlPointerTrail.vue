<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

// A bounded, event-driven overlay. It never handles input or loops while idle.
const canvas = ref<HTMLCanvasElement>()
onMounted(() => {
  const element = canvas.value!
  const host = element.parentElement!
  const context = element.getContext('2d')
  if (!context) return
  const preference = matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)')
  const points: { x: number; y: number; time: number }[] = []
  let frame = 0, width = 0, height = 0, left = 0, top = 0, color = ''
  const measure = () => {
    const bounds = host.getBoundingClientRect()
    left = bounds.left; top = bounds.top; width = bounds.width; height = bounds.height
    const ratio = Math.min(devicePixelRatio || 1, 1.5)
    element.width = Math.round(width * ratio); element.height = Math.round(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    color = getComputedStyle(host).getPropertyValue('--accent').trim() || '#d9b96d'
  }
  const clear = () => {
    cancelAnimationFrame(frame); frame = 0; points.length = 0
    context.clearRect(0, 0, width, height)
  }
  const paint = (now: number) => {
    frame = 0
    while (points.length && now - points[0].time > 650) points.shift()
    context.clearRect(0, 0, width, height)
    if (preference.matches || document.hidden) { points.length = 0; return }
    // Keep the first point until another move arrives, including low-rate mice.
    if (points.length < 2) return
    context.lineCap = 'round'; context.lineJoin = 'round'; context.strokeStyle = color
    // Light two-stroke trail keeps GPU overhead minimal over the backdrop video.
    for (const [lineWidth, strength] of [[8, .12], [2, .72]]) {
      context.lineWidth = lineWidth
      for (let i = 1; i < points.length; i++) {
        context.globalAlpha = strength * Math.max(0, 1 - (now - points[i - 1].time) / 520) * i / points.length
        context.beginPath(); context.moveTo(points[i - 1].x, points[i - 1].y)
        context.lineTo(points[i].x, points[i].y); context.stroke()
      }
    }
    frame = requestAnimationFrame(paint)
  }
  const move = (event: PointerEvent) => {
    if (preference.matches || document.hidden || event.pointerType !== 'mouse') return
    const point = { x: event.clientX - left, y: event.clientY - top, time: performance.now() }
    const last = points.at(-1)
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 5) return
    points.push(point)
    if (points.length > 14) points.shift()
    if (!frame) frame = requestAnimationFrame(paint)
  }
  if (typeof ResizeObserver === 'undefined') return
  const resize = new ResizeObserver(measure)
  const theme = new MutationObserver(measure)
  resize.observe(host)
  theme.observe(document.documentElement, { attributes: true })
  host.addEventListener('pointerenter', measure)
  host.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('visibilitychange', clear)
  preference.addEventListener('change', clear)
  measure()
  cleanup = () => {
    clear(); resize.disconnect(); theme.disconnect()
    host.removeEventListener('pointerenter', measure); host.removeEventListener('pointermove', move)
    document.removeEventListener('visibilitychange', clear); preference.removeEventListener('change', clear)
  }
})
let cleanup = () => {}
onBeforeUnmount(() => cleanup())
</script>

<template><canvas ref="canvas" class="pearl-pointer-trail" aria-hidden="true" /></template>
<style scoped>
.pearl-pointer-trail{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;will-change:transform}
@media(prefers-reduced-motion:reduce),(pointer:coarse){.pearl-pointer-trail{display:none}}
</style>
