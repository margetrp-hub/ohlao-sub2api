<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowUpRight, LoaderCircle, RefreshCw, X } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '../account/PearlAccountPage.vue'
import { customWorkspace, isEmbeddedGameMenu } from '@/theme/workspace-navigation'
import { authorizeApplicationFrame, isTrustedEmbeddedOrigin } from '../../lib/authorizedApplication'
import PearlGameView from './PearlGameView.vue'

const CustomContentPage = defineAsyncComponent(() => import('@/views/user/CustomPageView.vue'))
const { locale } = useI18n()
const route = useRoute(), router = useRouter(), app = useAppStore(), auth = useAuthStore(), settings = useAdminSettingsStore()
const ALLOWED_STUDIO_NAV_PATHS = new Set(['/keys', '/purchase', '/login', '/usage'])

function resolveAllowedStudioRoute(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null
  const trimmed = rawPath.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null
  try {
    const parsed = new URL(trimmed, window.location.origin)
    if (parsed.origin !== window.location.origin) return null
    const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/'
    if (!ALLOWED_STUDIO_NAV_PATHS.has(cleanPath)) return null
    return `${cleanPath}${parsed.search}${parsed.hash}`
  } catch {
    return null
  }
}

const item = computed(() => app.cachedPublicSettings?.custom_menu_items?.find(item => item.id === route.params.id)
  || (auth.isAdmin ? settings.customMenuItems.find(item => item.id === route.params.id) : undefined))
const kind = computed(() => {
  if (!item.value || item.value.page_slug || item.value.url.startsWith('md:')) return null
  const workspace = customWorkspace(item.value, false)
  return isEmbeddedGameMenu(item.value) ? 'game' : workspace === 'creation' ? 'studio' : null
})
const destination = computed(() => {
  if (!item.value) return ''
  try {
    let url = new URL(item.value.url, window.location.origin)
    if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) return ''
    for (const key of ['token', 'access_token', 'refresh_token', 'user_id', 'src_url', 'ui_mode']) url.searchParams.delete(key)
    // Bundled Studio follows the active Sub domain, including alternate entry domains, while preserving safe query params.
    if (kind.value === 'studio' && /^\/studio(?:\/(?:studio\.html)?)?$/.test(url.pathname)) {
      const normalized = new URL('/studio/studio.html', window.location.origin)
      url.searchParams.forEach((value, key) => normalized.searchParams.set(key, value))
      url = normalized
    }
    if (kind.value === 'game' && url.pathname === '/game') url.pathname = '/game/'
    return url.toString()
  } catch { return '' }
})
const frame = ref<HTMLIFrameElement | null>(null)
const frameSrc = ref('')
const status = ref<'idle' | 'pending' | 'ready' | 'failed'>('idle')
const error = ref('')
let launch: ReturnType<typeof authorizeApplicationFrame> | undefined
let generation = 0
const failureCopy: Record<string, string> = {
  LOGIN_EXPIRED: '当前登录已过期，请重新登录后重试。',
  AUTHORIZATION_TIMEOUT: '授权暂未完成，请重试或在原应用中登录。',
  AUTHORIZATION_CANCELLED: '已取消快捷登录，可重新授权。',
}
function cancel() {
  generation++
  launch?.cancel()
  launch = undefined
  status.value = 'idle'
  error.value = ''
}
async function openApplication() {
  cancel()
  frameSrc.value = ''
  if (!destination.value || !kind.value) return
  if (kind.value !== 'studio' || !isTrustedEmbeddedOrigin(destination.value)) { frameSrc.value = destination.value; return }
  const current = generation
  status.value = 'pending'
  try {
    launch = authorizeApplicationFrame(destination.value, () => auth.token, () => frame.value?.contentWindow ?? null)
    frameSrc.value = launch.url
    await launch.result
    if (current === generation) {
      status.value = 'ready'
      syncFrameTheme()
    }
  } catch (reason) {
    if (current !== generation) return
    status.value = 'failed'
    error.value = failureCopy[(reason as Error).message] || '快捷登录失败，请重试或在原应用中登录。'
  }
}
function cancelAuthorization() {
  cancel()
  // The receiver shows its own login UI; do not reload a previously stored account.
  status.value = 'failed'
  error.value = failureCopy.AUTHORIZATION_CANCELLED
}
function readHostStudioTokens(): Record<string, string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return {}
  const cs = window.getComputedStyle(document.documentElement)
  const pick = (name: string) => cs.getPropertyValue(name).trim()
  const tokens: Record<string, string> = {}
  const bg = pick('--canvas')
  const surface = pick('--surface')
  const soft = pick('--surface-soft')
  const border = pick('--border')
  const text = pick('--text')
  const muted = pick('--muted')
  const accent = pick('--accent')
  const onAccent = pick('--on-accent')
  const accentSoft = pick('--accent-soft')
  const radiusPanel = pick('--radius-panel')
  const radiusCtrl = pick('--radius-control')
  const fontSans = pick('--font-sans')
  if (bg) {
    tokens['--studio-bg'] = bg
    tokens['--ias-bg'] = bg
    tokens['--studio-stage-bg'] = bg
  }
  if (surface) {
    tokens['--studio-surface'] = surface
    tokens['--studio-surface-strong'] = surface
    tokens['--ias-surface'] = surface
  }
  if (soft) {
    tokens['--studio-surface-soft'] = soft
    tokens['--studio-surface-hover'] = soft
  }
  if (border) {
    tokens['--studio-border'] = border
    tokens['--studio-border-strong'] = border
    tokens['--ias-line'] = border
  }
  if (text) {
    tokens['--studio-text'] = text
    tokens['--studio-text-strong'] = text
    tokens['--ias-ink'] = text
  }
  if (muted) {
    tokens['--studio-muted'] = muted
    tokens['--ias-copy'] = muted
  }
  if (accent) {
    tokens['--studio-primary'] = accent
    tokens['--studio-primary-strong'] = accent
    tokens['--studio-cta-bg'] = accent
    tokens['--studio-cta-hover'] = accent
    tokens['--studio-accent'] = accent
    tokens['--studio-info'] = accent
    tokens['--ias-accent'] = accent
  }
  if (onAccent) tokens['--studio-on-primary'] = onAccent
  if (accentSoft) tokens['--studio-accent-soft'] = accentSoft
  if (radiusPanel) tokens['--studio-radius-panel'] = radiusPanel
  if (radiusCtrl) tokens['--studio-radius-control'] = radiusCtrl
  if (fontSans) tokens['--studio-font-sans'] = fontSans
  return tokens
}

function syncFrameTheme() {
  const win = frame.value?.contentWindow
  if (!win) return
  const doc = document.documentElement
  const scheme = doc.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  const palette = doc.getAttribute('data-palette') || 'vermilion'
  const design = doc.getAttribute('data-ui-design') || 'astryx'
  const pack = doc.getAttribute('data-ui-pack') || ''
  const uiTheme = doc.getAttribute('data-ui-theme') || 'pearl'
  const decoration = doc.getAttribute('data-pearl-decoration') || doc.getAttribute('data-ui-decoration') || 'auto'
  const font = doc.getAttribute('data-pearl-font') || doc.getAttribute('data-ui-font') || 'geist'
  const fontSize = doc.style.fontSize || ''
  win.postMessage(
    {
      type: 'ohlao:theme-sync',
      theme: scheme,
      scheme,
      palette,
      design,
      pack,
      uiTheme,
      decoration,
      font,
      fontSize,
      locale: String(locale.value || 'zh-CN'),
      embedded: true,
      tokens: readHostStudioTokens(),
    },
    window.location.origin,
  )
}

function onFrameMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin || event.source !== frame.value?.contentWindow) return
  const payload = event.data as { type?: string; path?: string } | null
  if (!payload) return
  if (payload.type === 'ohlao:balance-updated') {
    void auth.refreshUser?.().catch(() => undefined)
  } else if (payload.type === 'ohlao:navigate') {
    const safeRoute = resolveAllowedStudioRoute(payload.path)
    if (safeRoute) void router.push(safeRoute)
  }
}

let themeObserver: MutationObserver | undefined
onMounted(() => {
  window.addEventListener('message', onFrameMessage)
  themeObserver = new MutationObserver(syncFrameTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'class', 'data-ui-theme', 'data-ui-design', 'data-ui-pack', 'data-palette', 'data-pearl-decoration', 'data-ui-decoration', 'data-pearl-font', 'data-ui-font', 'style'],
  })
})
watch(() => locale.value, syncFrameTheme)
watch([destination, kind, () => auth.user?.id], openApplication, { immediate: true })
onBeforeUnmount(() => {
  window.removeEventListener('message', onFrameMessage)
  cancel()
  themeObserver?.disconnect()
})
</script>

<template>
  <PearlGameView v-if="kind === 'game'" />
  <CustomContentPage v-else-if="!kind" />
  <AppLayout v-else>
    <PearlAccountPage :title="item!.label">
      <template #actions>
        <span v-if="status === 'pending'" class="application-progress" role="status"><LoaderCircle :size="14" class="animate-spin" />正在登录<button type="button" class="btn btn-secondary" aria-label="取消快捷登录" @click="cancelAuthorization"><X :size="14" /></button></span>
        <a v-if="destination && !item!.hide_open_button" :href="destination" target="_blank" rel="noopener noreferrer" class="btn btn-secondary"><ArrowUpRight :size="15" />全屏打开</a>
      </template>
      <div v-if="!destination" class="application-error" role="alert">应用地址不可用，请联系管理员检查配置。</div>
      <div v-if="error" class="application-error" role="alert"><span>{{ error }}</span><button type="button" class="btn btn-secondary" @click="openApplication"><RefreshCw :size="14" />重试</button></div>
      <section v-if="frameSrc" class="application-frame pearl-account-surface">
        <iframe :key="frameSrc" ref="frame" :src="frameSrc" :title="item!.label" allow="fullscreen; clipboard-write" referrerpolicy="no-referrer" @load="syncFrameTheme" />
      </section>
    </PearlAccountPage>
  </AppLayout>
</template>

<style scoped>
.application-progress{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}
.application-error{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;font-size:12px;line-height:1.6;color:var(--danger)}
.application-frame{padding:0!important;overflow:hidden;min-width:0}
.application-frame iframe{display:block;width:100%;height:calc(100dvh - 156px);min-height:420px;border:0;background:var(--canvas)}
@media(max-width:600px){.application-frame iframe{height:calc(100dvh - 150px);min-height:360px}.application-progress{gap:4px}.application-error{align-items:flex-start}}
</style>
