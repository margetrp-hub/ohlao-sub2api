<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useMediaQuery } from '@vueuse/core'
import LoginBackdrop from '@/components/theme/LoginBackdrop.vue'
import { useAppStore } from '@/stores/app'
import { sanitizeUrl } from '@/utils/url'

const SUBSITE_DEFAULT_AUTH_POSTER = '/assets/theme/login-videos/subsite-default.webp'

const compact = useMediaQuery('(max-width: 860px)')
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const blocked = ref(false)
const customVideoFailed = ref(false)
const motion = computed(() => !blocked.value && !reduced.value && !compact.value)

const appStore = getActivePinia() ? useAppStore() : null
function readInjectedAppConfig(): { is_subsite?: boolean; subsite_login_media_url?: string; subsite_login_media_type?: string } {
  if (typeof window === 'undefined') return {}
  return ((window as { __APP_CONFIG__?: { is_subsite?: boolean; subsite_login_media_url?: string; subsite_login_media_type?: string } }).__APP_CONFIG__) || {}
}

const isSubsite = computed(() => Boolean(appStore?.isSubsite || readInjectedAppConfig().is_subsite))
const customMediaUrl = computed(() => {
  const raw = (appStore?.subsiteLoginMediaUrl || readInjectedAppConfig().subsite_login_media_url || '').trim()
  if (!raw) return ''
  const clean = sanitizeUrl(raw, { allowRelative: true })
  if (!clean || /\.svgz?(\?|$)/i.test(clean)) return ''
  return clean
})
const customMediaType = computed<'image' | 'video' | ''>(() => {
  if (!customMediaUrl.value) return ''
  const rawType = (appStore?.subsiteLoginMediaType || readInjectedAppConfig().subsite_login_media_type || '').trim().toLowerCase()
  if (rawType === 'video' || /\.(mp4|webm)(\?|$)/i.test(customMediaUrl.value)) return 'video'
  return 'image'
})
watch(customMediaUrl, () => { customVideoFailed.value = false })
const showCustomVideo = computed(() => Boolean(isSubsite.value && customMediaUrl.value && customMediaType.value === 'video' && !compact.value && !reduced.value && !customVideoFailed.value))
const subsitePosterSrc = computed(() => {
  if (customMediaUrl.value && customMediaType.value === 'image') return customMediaUrl.value
  return SUBSITE_DEFAULT_AUTH_POSTER
})
</script>

<template>
  <div class="pearl-auth-media">
    <LoginBackdrop v-if="!isSubsite" theme="space-relay" :motion="motion" :entering="false" :defer="compact || blocked" @blocked="blocked = true" />
    <div v-else class="login-backdrop pearl-auth-subsite-backdrop" aria-hidden="true">
      <img class="login-scene-poster" :src="subsitePosterSrc" alt="" width="1229" height="1080" fetchpriority="high" />
      <video
        v-if="showCustomVideo"
        class="login-scene-video is-ready"
        :src="customMediaUrl"
        :poster="SUBSITE_DEFAULT_AUTH_POSTER"
        autoplay
        muted
        loop
        playsinline
        preload="auto"
        @error="customVideoFailed = true"
      />
    </div>
  </div>
</template>

<style scoped>
.pearl-auth-media{position:relative;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;border-radius:inherit;background:#14252b}
.pearl-auth-media :deep(.login-backdrop){position:absolute;inset:0;z-index:0;width:100%;height:100%;overflow:hidden;pointer-events:none}
.pearl-auth-media :deep(.login-scene-poster),.pearl-auth-media :deep(.login-scene-video){position:absolute;inset:0;display:block;width:100%;height:100%;max-width:none;object-fit:cover;object-position:left center}
.pearl-auth-media :deep(.login-scene-video){opacity:0;transition:opacity .65s ease;transform:translate3d(0,0,0);backface-visibility:hidden;will-change:opacity}
.pearl-auth-media :deep(.login-scene-video.is-ready){opacity:1}
@media(prefers-reduced-motion:reduce){.pearl-auth-media :deep(.login-scene-video){transition:none}}
</style>
