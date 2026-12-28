<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowUpRight, LoaderCircle, RefreshCw, X } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { authorizeApplicationFrame } from '@/ui/pearl/lib/authorizedApplication'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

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

const frame = ref<HTMLIFrameElement | null>(null)
const frameSrc = ref('')
const status = ref<'idle' | 'pending' | 'ready' | 'failed'>('idle')
const error = ref('')
let launch: ReturnType<typeof authorizeApplicationFrame> | undefined
let generation = 0
let themeObserver: MutationObserver | undefined

const studioDestination = computed(() => {
  const rawMode = String(Array.isArray(route.query.mode) ? route.query.mode[0] : route.query.mode ?? '')
    .trim()
    .toLowerCase()
  const modeParam = rawMode === 'video' || rawMode === 'image' ? rawMode : ''
  if (typeof window === 'undefined') {
    return modeParam ? `/studio/studio.html?mode=${modeParam}` : '/studio/studio.html'
  }
  const url = new URL('/studio/studio.html', window.location.origin)
  if (modeParam) url.searchParams.set('mode', modeParam)
  return url.toString()
})

function resolveStudioTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.getAttribute('data-theme') === 'dark' ||
    document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'light'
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

function syncStudioTheme(): void {
  const win = frame.value?.contentWindow
  if (!win) return
  const doc = document.documentElement
  const scheme = resolveStudioTheme()
  win.postMessage(
    {
      type: 'ohlao:theme',
      theme: scheme,
      palette: doc.getAttribute('data-palette') || 'vermilion',
      design: doc.getAttribute('data-ui-design') || 'astryx',
      pack: doc.getAttribute('data-ui-pack') || '',
      decoration: doc.getAttribute('data-pearl-decoration') || doc.getAttribute('data-ui-decoration') || 'auto',
      font: doc.getAttribute('data-pearl-font') || doc.getAttribute('data-ui-font') || 'geist',
      locale: String(locale.value || 'zh-CN'),
      scheme,
      embedded: true,
      tokens: readHostStudioTokens(),
    },
    window.location.origin,
  )
}

function onFrameMessage(event: MessageEvent): void {
  if (event.origin !== window.location.origin || event.source !== frame.value?.contentWindow) return
  const payload = event.data as { type?: string; path?: string } | null
  if (payload?.type === 'ohlao:balance-updated') {
    void auth.refreshUser?.().catch(() => undefined)
  } else if (payload?.type === 'ohlao:navigate') {
    const safeRoute = resolveAllowedStudioRoute(payload.path)
    if (safeRoute) void router.push(safeRoute)
  } else if (payload?.type === 'ohlao:studio:auth-required') {
    frameSrc.value = ''
    status.value = 'failed'
    error.value = t('admin.settings.features.studioGame.authFailed')
  }
}

function cancel(): void {
  generation += 1
  launch?.cancel()
  launch = undefined
  frameSrc.value = ''
  status.value = 'idle'
  error.value = ''
}

async function openStudio(): Promise<void> {
  cancel()
  const current = generation
  status.value = 'pending'
  try {
    launch = authorizeApplicationFrame(
      studioDestination.value,
      () => auth.token,
      () => frame.value?.contentWindow ?? null,
    )
    frameSrc.value = launch.url
    await launch.result
    if (current === generation) {
      status.value = 'ready'
      syncStudioTheme()
    }
  } catch (reason) {
    if (current !== generation) return
    const code = reason instanceof Error ? reason.message : ''
    frameSrc.value = ''
    status.value = 'failed'
    if (code === 'LOGIN_EXPIRED') {
      error.value = t('admin.settings.features.studioGame.loginExpired')
    } else if (code === 'AUTHORIZATION_CANCELLED') {
      error.value = t('admin.settings.features.studioGame.authCancelled')
    } else {
      error.value = t('admin.settings.features.studioGame.authFailed')
    }
  }
}

function cancelAuth(): void {
  cancel()
  status.value = 'failed'
  error.value = t('admin.settings.features.studioGame.authCancelled')
}

onMounted(() => {
  window.addEventListener('message', onFrameMessage)
  themeObserver = new MutationObserver(syncStudioTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [
      'data-theme',
      'class',
      'data-ui-theme',
      'data-ui-design',
      'data-ui-pack',
      'data-palette',
      'data-pearl-decoration',
      'data-ui-decoration',
      'data-pearl-font',
      'data-ui-font',
      'style',
    ],
  })
})

watch(() => locale.value, syncStudioTheme)

watch([() => auth.user?.id, studioDestination], openStudio, { immediate: true })
onBeforeUnmount(() => {
  window.removeEventListener('message', onFrameMessage)
  themeObserver?.disconnect()
  cancel()
})
</script>

<template>
  <AppLayout>
    <div class="studio-shell">
      <div v-if="error" class="studio-alert" role="alert">
        <span>{{ error }}</span>
        <button type="button" class="btn btn-secondary btn-sm" @click="openStudio">
          {{ t('admin.settings.features.studioGame.retry') }}
        </button>
      </div>

      <section v-if="frameSrc" class="studio-frame-wrap">
        <div v-if="status === 'pending'" class="studio-floating-status" role="status">
          <LoaderCircle :size="13" class="animate-spin" />
          <span>{{ t('admin.settings.features.studioGame.connecting') }}</span>
          <button type="button" class="studio-float-close" @click="cancelAuth">
            <X :size="12" />
          </button>
        </div>

        <div class="studio-floating-actions">
          <button
            type="button"
            class="studio-float-btn"
            :title="t('common.refresh')"
            :aria-label="t('common.refresh')"
            @click="openStudio"
          >
            <RefreshCw :size="14" />
          </button>
          <a
            :href="studioDestination"
            target="_blank"
            rel="noopener noreferrer"
            class="studio-float-btn"
            :title="t('admin.settings.features.studioGame.openFullscreen')"
            :aria-label="t('admin.settings.features.studioGame.openFullscreen')"
          >
            <ArrowUpRight :size="14" />
          </a>
        </div>

        <iframe
          :key="frameSrc"
          ref="frame"
          :src="frameSrc"
          :title="t('nav.creativeStudio')"
          allow="fullscreen; clipboard-write"
          referrerpolicy="no-referrer"
          @load="syncStudioTheme"
        />
      </section>
    </div>
  </AppLayout>
</template>

<style scoped>
.studio-shell {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.studio-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  font-size: 0.85rem;
}
.studio-frame-wrap {
  position: relative;
  overflow: hidden;
  border-radius: var(--radius-panel, 14px);
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: var(--panel-shadow);
}
.studio-floating-status {
  position: absolute;
  top: 10px;
  left: 12px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-size: 12px;
  color: var(--muted);
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.12);
}
.studio-float-close {
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  padding: 0 2px;
  display: inline-flex;
  align-items: center;
}
.studio-floating-actions {
  position: absolute;
  top: 11px;
  right: 12px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.studio-float-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  -webkit-backdrop-filter: blur(8px);backdrop-filter: blur(8px);
  color: var(--text);
  cursor: pointer;
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.studio-float-btn:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
}
.studio-frame-wrap iframe {
  display: block;
  width: 100%;
  height: calc(100dvh - 88px);
  min-height: 500px;
  border: 0;
}
</style>
