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
  const doc = document.documentElement
  const theme = resolveTheme()
  const scheme = doc.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  const palette = doc.getAttribute('data-palette') || 'vermilion'
  const design = doc.getAttribute('data-ui-design') || 'astryx'
  const uiTheme = doc.getAttribute('data-ui-theme') || 'pearl'
  const decoration = doc.getAttribute('data-pearl-decoration') || doc.getAttribute('data-ui-decoration') || 'auto'
  const font = doc.getAttribute('data-pearl-font') || doc.getAttribute('data-ui-font') || 'geist'
  const fontSize = doc.style.fontSize || ''
  win.postMessage(
    { type: 'ohlao:theme-sync', theme, scheme, palette, design, uiTheme, decoration, font, fontSize },
    window.location.origin,
  )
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
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ui-theme', 'data-ui-design', 'data-palette', 'data-pearl-decoration', 'data-ui-decoration', 'data-pearl-font', 'data-ui-font', 'style'] })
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
.game-frame {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  min-width: 0;
}
.game-frame iframe {
  flex: 1 1 auto;
  display: block;
  width: 100%;
  height: 100%;
  min-height: 360px;
  border: 0;
  background: transparent;
}
@media (max-width: 600px) {
  .game-frame iframe {
    min-height: 320px;
  }
}
</style>
