<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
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
const route = useRoute(), app = useAppStore(), auth = useAuthStore(), settings = useAdminSettingsStore()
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
    // Bundled Studio follows the active Sub domain, including alternate entry domains.
    if (kind.value === 'studio' && /^\/studio(?:\/(?:studio\.html)?)?$/.test(url.pathname)) {
      url = new URL('/studio/studio.html', window.location.origin)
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
    if (current === generation) status.value = 'ready'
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
function syncFrameTheme() {
  const win = frame.value?.contentWindow
  if (!win) return
  const doc = document.documentElement
  const scheme = doc.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  const palette = doc.getAttribute('data-palette') || 'vermilion'
  const design = doc.getAttribute('data-ui-design') || 'astryx'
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
      uiTheme,
      decoration,
      font,
      fontSize,
    },
    window.location.origin,
  )
}
let themeObserver: MutationObserver | undefined
onMounted(() => {
  themeObserver = new MutationObserver(syncFrameTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-ui-theme', 'data-ui-design', 'data-palette', 'data-pearl-decoration', 'data-ui-decoration', 'data-pearl-font', 'data-ui-font', 'style'],
  })
})
watch([destination, kind, () => auth.user?.id], openApplication, { immediate: true })
onBeforeUnmount(() => {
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
