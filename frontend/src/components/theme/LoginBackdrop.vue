<template>
  <div class="login-backdrop" :data-theme="theme" :data-motion="motion" :data-entering="entering" :data-media-state="failed ? 'fallback' : playing ? 'playing' : 'paused'" aria-hidden="true">
    <img class="login-scene-poster" :src="poster" alt="" width="1280" height="720" fetchpriority="high" />
    <span ref="mediaHost" class="login-video-host" style="display:contents" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { AUTH_VIDEO, AUTH_POSTER, claimEntryMedia } from '@/ui/public/entryMedia'
import type { UiThemeId } from '@/theme/ui-theme-registry'
const props = defineProps<{ theme: UiThemeId; motion: boolean; entering: boolean; defer?: boolean }>()
const emit = defineEmits<{ blocked: [] }>()
// Liquid Glass intentionally reuses the lightweight relay poster/video asset.
// Its glass treatment is CSS-only, so switching themes never creates a missing
// media request or changes the login flow contract.
const asset = computed(() => `/assets/theme/login-videos/${props.theme === 'liquid-glass' ? 'space-relay' : props.theme}`)
const videoAsset = computed(() => props.theme === 'space-relay' || props.theme === 'liquid-glass'
  ? AUTH_VIDEO
  : `${asset.value}.mp4`)
const poster = computed(() => props.theme === 'space-relay' || props.theme === 'liquid-glass' ? AUTH_POSTER : `${asset.value}.webp`)
const mediaHost = ref<HTMLElement>()
const video = shallowRef<HTMLVideoElement>()
const videoSource = ref<string>()
const ready = ref(false), playing = ref(false), failed = ref(false)
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const connection = (navigator as Navigator & {
  connection?: EventTarget & { saveData?: boolean; effectiveType?: string }
}).connection
let disposed = false
let playbackRequest = 0
function shouldUsePoster() {
  return props.defer || reducedMotion.matches || connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || '')
}
function releaseVideo() {
  const element = video.value
  if (element) {
    element.removeEventListener('playing', onPlaying)
    element.removeEventListener('pause', onPause)
    element.removeEventListener('error', onError)
    element.pause()
    element.removeAttribute('src')
    element.load()
    element.remove()
    video.value = undefined
  }
  videoSource.value = undefined
  ready.value = false
  playing.value = false
}
async function syncPlayback() {
  const request = ++playbackRequest
  if (disposed) return
  // Removing the source also stops a video already loading when the network or motion preference changes.
  if (shouldUsePoster()) { releaseVideo(); return }
  if (!props.motion || document.hidden) { video.value?.pause(); playing.value = false; return }
  if (failed.value) return
  if (!videoSource.value) {
    if (!mediaHost.value) return
    videoSource.value = videoAsset.value
    const element = claimEntryMedia(videoAsset.value) || document.createElement('video')
    element.className = 'login-scene-video'
    element.muted = true; element.loop = true; element.playsInline = true; element.preload = 'auto'
    element.disablePictureInPicture = true; element.poster = poster.value
    if (element.getAttribute('src') !== videoAsset.value) element.src = videoAsset.value
    element.addEventListener('playing', onPlaying); element.addEventListener('pause', onPause); element.addEventListener('error', onError)
    video.value = element
    mediaHost.value.append(element)
  }
  const element = video.value
  if (!element || disposed || request !== playbackRequest) return
  element.muted = true
  try { await element.play() } catch (error) {
    if (disposed || request !== playbackRequest || element !== video.value || error instanceof DOMException && error.name === 'AbortError') return
    playing.value = false
    if (error instanceof DOMException && error.name === 'NotAllowedError') emit('blocked')
  }
}
function onPlaying(event: Event) {
  if (event.target !== video.value) return
  if (shouldUsePoster() || !props.motion || document.hidden) { void syncPlayback(); return }
  playing.value = true
  ready.value = true
  video.value?.classList.add('is-ready')
}
function onPause(event: Event) { if (event.target === video.value) playing.value = false }
function onError(event: Event) {
  if (event.target !== video.value) return
  ++playbackRequest
  failed.value = true
  releaseVideo()
}
watch([() => props.theme, () => props.motion, () => props.defer], ([theme], [previousTheme]) => {
  if (theme !== previousTheme) { releaseVideo(); failed.value = false }
  void syncPlayback()
})
onMounted(() => {
  document.addEventListener('visibilitychange', syncPlayback)
  reducedMotion.addEventListener?.('change', syncPlayback)
  connection?.addEventListener?.('change', syncPlayback)
  void syncPlayback()
})
onBeforeUnmount(() => {
  disposed = true
  ++playbackRequest
  releaseVideo()
  document.removeEventListener('visibilitychange', syncPlayback)
  reducedMotion.removeEventListener?.('change', syncPlayback)
  connection?.removeEventListener?.('change', syncPlayback)
})
</script>
