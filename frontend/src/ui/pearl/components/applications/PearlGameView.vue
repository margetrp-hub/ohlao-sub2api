<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
const router = useRouter()
const frame = ref<HTMLIFrameElement | null>(null)
function resolveTheme(): 'light' | 'dark' | 'pearl' {
  const doc = document.documentElement
  if (doc.getAttribute('data-theme') === 'dark') return 'dark'
  if (doc.getAttribute('data-ui-theme') === 'pearl') return 'pearl'
  return 'light'
}
function syncFrameTheme() {
  const win = frame.value?.contentWindow
  if (!win) return
  const cs = getComputedStyle(document.documentElement)
  const theme = resolveTheme()
  const tokens: Record<string, string> = {}
  const bg = cs.getPropertyValue('--canvas').trim() || cs.getPropertyValue('--bg').trim()
  const surface = cs.getPropertyValue('--surface').trim()
  const accent = cs.getPropertyValue('--accent').trim()
  const border = cs.getPropertyValue('--border').trim()
  if (bg) tokens['--hlm-bg'] = bg
  if (surface) tokens['--hlm-surface'] = surface
  if (accent) tokens['--hlm-primary'] = accent
  if (border) tokens['--hlm-border'] = border
  win.postMessage({ type: 'ohlao:theme', theme, tokens }, window.location.origin)
}
let themeObserver: MutationObserver | undefined
const ALLOWED_GAME_ROUTES = new Set(['/studio', '/purchase', '/keys', '/profile'])
function onFrameMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin || event.source !== frame.value?.contentWindow) return
  const payload = event.data as { type?: string; path?: string } | null
  if (!payload) return
  if (payload.type === 'ohlao:open-profile') {
    void router.push('/profile')
  } else if (payload.type === 'ohlao:navigate' && payload.path && ALLOWED_GAME_ROUTES.has(payload.path)) {
    void router.push(payload.path)
  } else if (payload.type === 'ohlao:balance-updated') {
    void import('@/stores/auth').then(({ useAuthStore }) => useAuthStore().refreshUser?.()).catch(() => undefined)
  }
}
onMounted(() => {
  window.addEventListener('message', onFrameMessage)
  themeObserver = new MutationObserver(syncFrameTheme)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui-theme', 'data-palette'] })
})
onBeforeUnmount(() => {
  window.removeEventListener('message', onFrameMessage)
  themeObserver?.disconnect()
})
</script>

<template>
  <AppLayout>
    <section class="game-frame" aria-label="活动中心">
      <iframe
        ref="frame"
        src="/game/"
        title="活动中心"
        sandbox="allow-scripts allow-same-origin allow-forms"
        referrerpolicy="no-referrer"
        allow="clipboard-write"
        @load="syncFrameTheme"
      />
    </section>
  </AppLayout>
</template>

<style scoped>
.game-frame{padding:0!important;overflow:hidden;min-width:0}
.game-frame iframe{display:block;width:100%;height:calc(100dvh - 96px);min-height:360px;border:0;background:var(--canvas)}
@media(max-width:600px){.game-frame iframe{height:calc(100dvh - 84px);min-height:320px}}
</style>
