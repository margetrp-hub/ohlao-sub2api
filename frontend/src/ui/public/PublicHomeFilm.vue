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
let playTimer: ReturnType<typeof setTimeout> | undefined

function clearPlayTimer() {
  if (playTimer !== undefined) {
    clearTimeout(playTimer)
    playTimer = undefined
  }
}

function release() {
  clearPlayTimer()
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
    // Defer MP4 decode/play slightly until chapter page-turn animation settles so
    // hardware video init never stutters mid-scroll while the poster stays crisp.
    clearPlayTimer()
    playTimer = setTimeout(() => {
      playTimer = undefined
      if (!visible || document.hidden || !film.value) return
      if (!film.value.hasAttribute('src')) film.value.src = props.src
      film.value.play().catch(() => { /* Keep the poster if autoplay is unavailable. */ })
    }, 220)
  } else {
    clearPlayTimer()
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
