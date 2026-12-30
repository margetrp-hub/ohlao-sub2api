<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const emit = defineEmits<{
  'navigate-tab': [tab: 'checkin' | 'game' | 'affiliate' | 'rebates']
}>()

const router = useRouter()
const authStore = useAuthStore()
const frame = ref<HTMLIFrameElement | null>(null)
const frameSrc = computed(() => (props.embedded ? '/game/?embed=1' : '/game/'))

function resolveTheme(): 'light' | 'dark' | 'pearl' {
  const doc = document.documentElement
  if (doc.getAttribute('data-theme') === 'dark') return 'dark'
  if (doc.getAttribute('data-ui-theme') === 'pearl') return 'pearl'
  return 'light'
}

function readHostThemeTokens(): Record<string, string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return {}
  const cs = window.getComputedStyle(document.documentElement)
  const pick = (name: string) => cs.getPropertyValue(name).trim()
  const tokens: Record<string, string> = {}
  const map: Array<[string, string]> = [
    ['--hlm-bg', '--canvas'],
    ['--hlm-surface', '--surface'],
    ['--hlm-surface-muted', '--surface-soft'],
    ['--hlm-field', '--surface-soft'],
    ['--hlm-border', '--border'],
    ['--hlm-text', '--text'],
    ['--hlm-text-muted', '--muted'],
    ['--hlm-primary', '--accent'],
    ['--hlm-primary-fg', '--on-accent'],
    ['--hlm-primary-soft', '--accent-soft'],
    ['--hlm-accent', '--accent'],
    ['--hlm-radius-panel', '--radius-panel'],
    ['--hlm-radius-ctrl', '--radius-control'],
    ['--hlm-panel-shadow', '--panel-shadow'],
    ['--hlm-font-sans', '--font-sans'],
  ]
  for (const [targetKey, sourceKey] of map) {
    const val = pick(sourceKey)
    if (val) tokens[targetKey] = val
  }
  return tokens
}

function syncFrameAuth() {
  const win = frame.value?.contentWindow
  if (!win) return
  try {
    const token = authStore.token || (authStore.isAuthenticated ? window.localStorage.getItem('auth_token') || '' : '')
    win.postMessage({ type: 'ohlao:auth-sync', token }, window.location.origin)
  } catch {
    // Ignore storage read restrictions.
  }
}

function syncFrameTheme() {
  const win = frame.value?.contentWindow
  if (!win) return
  const doc = document.documentElement
  const theme = resolveTheme()
  const scheme = doc.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  const palette = doc.getAttribute('data-palette') || 'vermilion'
  const design = doc.getAttribute('data-ui-design') || 'astryx'
  const pack = doc.getAttribute('data-ui-pack') || ''
  const uiTheme = doc.getAttribute('data-ui-theme') || 'pearl'
  const decoration = doc.getAttribute('data-pearl-decoration') || doc.getAttribute('data-ui-decoration') || 'auto'
  const font = doc.getAttribute('data-pearl-font') || doc.getAttribute('data-ui-font') || 'geist'
  const fontSize = doc.style.fontSize || ''
  const locale = (doc.getAttribute('lang') || window.localStorage.getItem('locale') || 'zh-CN').toLowerCase().startsWith('en')
    ? 'en'
    : 'zh-CN'
  const tokens = readHostThemeTokens()
  win.postMessage(
    {
      type: 'ohlao:theme-sync',
      theme,
      scheme,
      palette,
      design,
      pack,
      uiTheme,
      decoration,
      font,
      fontSize,
      locale,
      embedded: props.embedded,
      tokens,
    },
    window.location.origin,
  )
}

function onFrameLoad() {
  syncFrameAuth()
  syncFrameTheme()
}

let themeObserver: MutationObserver | undefined
const ALLOWED_GAME_ROUTES = new Set(['/studio', '/purchase', '/keys', '/usage', '/profile', '/activities', '/login'])
const ALLOWED_TABS = new Set(['checkin', 'game', 'affiliate', 'rebates'])

watch(() => authStore.token, () => {
  syncFrameAuth()
})

function onFrameMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin || event.source !== frame.value?.contentWindow) return
  const payload = event.data as { type?: string; path?: string; tab?: string } | null
  if (!payload) return
  if (payload.type === 'ohlao:navigate-tab' && payload.tab && ALLOWED_TABS.has(payload.tab)) {
    const targetTab = payload.tab as 'checkin' | 'game' | 'affiliate' | 'rebates'
    if (props.embedded) {
      emit('navigate-tab', targetTab)
    } else {
      void router.push({ path: '/activities', query: { tab: targetTab } })
    }
  } else if (payload.type === 'ohlao:open-profile') {
    void router.push('/profile')
  } else if (payload.type === 'ohlao:navigate' && payload.path && ALLOWED_GAME_ROUTES.has(payload.path)) {
    void router.push(payload.path)
  } else if (payload.type === 'ohlao:balance-updated') {
    void import('@/stores/auth').then(({ useAuthStore }) => useAuthStore().refreshUser?.()).catch(() => undefined)
  }
}

function syncRootGameFrameAttr(active: boolean) {
  if (typeof document === 'undefined') return
  if (active) document.documentElement.dataset.pearlGameFrame = '1'
  else delete document.documentElement.dataset.pearlGameFrame
}

watch(() => props.embedded, (embedded) => {
  syncRootGameFrameAttr(!embedded)
}, { immediate: true })

onMounted(() => {
  syncRootGameFrameAttr(!props.embedded)
  window.addEventListener('message', onFrameMessage)
  themeObserver = new MutationObserver(syncFrameTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [
      'data-theme',
      'data-ui-theme',
      'data-ui-design',
      'data-ui-pack',
      'data-palette',
      'data-pearl-decoration',
      'data-ui-decoration',
      'data-pearl-font',
      'data-ui-font',
      'lang',
      'style',
    ],
  })
})

onBeforeUnmount(() => {
  syncRootGameFrameAttr(false)
  window.removeEventListener('message', onFrameMessage)
  themeObserver?.disconnect()
})
</script>

<template>
  <section :class="embedded ? 'activity-game-frame' : 'game-frame'" aria-label="游戏中心">
    <iframe
      ref="frame"
      :src="frameSrc"
      title="游戏中心"
      sandbox="allow-scripts allow-same-origin allow-forms"
      referrerpolicy="no-referrer"
      allow="clipboard-write"
      @load="onFrameLoad"
    />
  </section>
</template>

<style scoped>
.game-frame,
.activity-game-frame {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  min-width: 0;
}
.game-frame iframe,
.activity-game-frame iframe {
  flex: 1 1 auto;
  display: block;
  width: 100%;
  height: 100%;
  min-height: 360px;
  border: 0;
  background: transparent;
}
@media (max-width: 600px) {
  .game-frame iframe,
  .activity-game-frame iframe {
    min-height: 320px;
  }
}
</style>
