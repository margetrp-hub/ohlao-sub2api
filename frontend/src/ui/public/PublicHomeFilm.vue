<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ src: string; poster: string }>()
const film = ref<HTMLVideoElement>()
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const connection = (navigator as Navigator & {
  connection?: EventTarget & { saveData?: boolean; effectiveType?: string }
}).connection
let observer: IntersectionObserver | undefined
let visible = false

function release() {
  const video = film.value
  if (!video?.hasAttribute('src')) return
  video.pause()
  video.removeAttribute('src')
  video.load()
}
function sync() {
  const video = film.value
  if (!video) return
  if (motion.matches || connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || '')) {
    release()
  } else if (visible && !document.hidden) {
    if (!video.hasAttribute('src')) video.src = props.src
    video.play().catch(() => { /* Keep the poster if autoplay is unavailable. */ })
  } else {
    video.pause()
  }
}
onMounted(() => {
  if (!window.IntersectionObserver) return
  observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.1
    sync()
  }, { threshold: 0.1 })
  observer.observe(film.value!)
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  connection?.addEventListener?.('change', sync)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('visibilitychange', sync)
  motion.removeEventListener('change', sync)
  connection?.removeEventListener?.('change', sync)
  release()
})
</script>

<template>
  <video ref="film" :poster="poster" preload="none" muted loop playsinline aria-hidden="true" />
</template>
