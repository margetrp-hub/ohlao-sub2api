/**
 * /studio — Native zero-iframe AI Creative Studio inside PearlWorkspaceShell.
 * Mounts CraftStudio React 19 directly in the same DOM tree with:
 * - Zero iframe & zero postMessage auth handshake
 * - Instant live CraftUI CSS token / theme / Liquid Glass inheritance
 * - Direct React Router SPA navigation & live wallet balance refresh
 * - Build-time PostCSS scoping under .ohlao-studio-host (zero global CSS leakage)
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import { UiPopconfirm } from '@ai-design-system/react/primitives'
import type { StudioNativeHostProps } from '@embedded-studio/StudioApp.jsx'
import { useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore } from '@/stores/appearance'

let resetBootstrapRef: (() => void) | null = null

const LazyNativeStudio = lazy(async () => {
  const g = globalThis as Record<string, unknown>
  g.__OHLAO_STUDIO_NATIVE_HOST__ = true
  g.__OHLAO_STUDIO_ASSET_BASE__ = '/studio/'
  if (import.meta.env.DEV && import.meta.env.VITE_DEV_EMBED_ORIGIN) {
    g.__OHLAO_STUDIO_EMBED_ORIGIN__ = String(import.meta.env.VITE_DEV_EMBED_ORIGIN)
  }
  const [
    { StudioApp },
    { StudioErrorBoundary },
    { clearCurrentSessionCache },
    { resetStudioEmbeddedBootstrap },
  ] = await Promise.all([
    import('@embedded-studio/StudioApp.jsx'),
    import('@embedded-studio/studio/components/StudioErrorBoundary.jsx'),
    import('@embedded-studio/studio/runtime/studioShared.js'),
    import('@embedded-studio/aiGatewayClient'),
  ])
  resetBootstrapRef = resetStudioEmbeddedBootstrap
  return {
    default: function NativeStudioMount({ nativeHost }: { nativeHost: StudioNativeHostProps }) {
      return (
        <StudioErrorBoundary scope="root" onClearCache={clearCurrentSessionCache}>
          <StudioApp nativeHost={nativeHost} />
        </StudioErrorBoundary>
      )
    },
  }
})

function StudioContent() {
  const { locale, t } = useLocale()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken)
  const userId = useAuthStore((s) => s.user?.id)

  const mode = useAppearanceStore((s) => s.mode)
  const palette = useAppearanceStore((s) => s.palette)
  const design = useAppearanceStore((s) => s.design)
  const setModePreference = useAppearanceStore((s) => s.setModePreference)

  const hostRef = useRef<HTMLDivElement | null>(null)
  const [remountKey, setRemountKey] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  const rawMode = (searchParams.get('mode') || '').trim().toLowerCase()
  const studioMode: 'image' | 'video' | '' =
    rawMode === 'video' || rawMode === 'image' ? rawMode : ''

  const handleRefresh = useCallback(() => {
    resetBootstrapRef?.()
    setRemountKey((k) => k + 1)
  }, [])

  const handleToggleFullscreen = useCallback(() => {
    const el = hostRef.current
    if (!el) return
    if (!document.fullscreenElement) {
      void el
        .requestFullscreen?.()
        .then(() => setIsFullscreen(true))
        .catch(() => undefined)
    } else {
      void document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => undefined)
    }
  }, [])

  const headerActions = useMemo(
    () => (
      <div className="studio-native-header-actions">
        <UiPopconfirm
          tone="warning"
          side="bottom"
          align="end"
          title={locale === 'zh' ? '重新同步创作工作台？' : 'Reload Creative Studio?'}
          description={
            locale === 'zh'
              ? '将重新加载创作台会话与模型连接，未保存的临时输入可能会重置。'
              : 'Reloads Studio connection and session state. Unsaved drafts may reset.'
          }
          confirmLabel={locale === 'zh' ? '确认刷新' : 'Reload'}
          cancelLabel={t('common.cancel')}
          onConfirm={handleRefresh}
          trigger={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              title={locale === 'zh' ? '重新同步创作台' : 'Refresh Studio'}
            >
              <RefreshCw size={14} />
              <span>{locale === 'zh' ? '刷新' : 'Refresh'}</span>
            </button>
          }
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleToggleFullscreen}
          title={
            isFullscreen
              ? locale === 'zh'
                ? '退出全屏'
                : 'Exit fullscreen'
              : locale === 'zh'
                ? '全屏创作'
                : 'Fullscreen'
          }
        >
          {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          <span>
            {isFullscreen
              ? locale === 'zh'
                ? '退出全屏'
                : 'Exit'
              : locale === 'zh'
                ? '全屏'
                : 'Fullscreen'}
          </span>
        </button>
      </div>
    ),
    [handleRefresh, handleToggleFullscreen, isFullscreen, locale, t],
  )

  useWorkspaceHeader(t('nav.creativeStudio'), headerActions)

  const handleNavigate = useCallback(
    (path: string) => {
      void navigate(path)
    },
    [navigate],
  )

  const handleBalanceUpdated = useCallback(() => {
    void refreshUser().catch(() => undefined)
  }, [refreshUser])

  const handleThemeToggle = useCallback(() => {
    setModePreference(mode === 'dark' ? 'light' : 'dark')
  }, [mode, setModePreference])

  const handleRefreshAuthToken = useCallback(async () => {
    return refreshAccessToken()
  }, [refreshAccessToken])

  const nativeHost = useMemo<StudioNativeHostProps>(
    () => ({
      embedded: true,
      theme: mode,
      locale: locale === 'en' ? 'en' : 'zh-CN',
      mode: studioMode,
      onNavigate: handleNavigate,
      onBalanceUpdated: handleBalanceUpdated,
      onThemeToggle: handleThemeToggle,
      onRefreshAuthToken: handleRefreshAuthToken,
    }),
    [handleBalanceUpdated, handleNavigate, handleRefreshAuthToken, handleThemeToggle, locale, mode, studioMode],
  )

  return (
    <div
      ref={hostRef}
      className="ohlao-studio-host"
      data-theme={mode}
      data-ias-theme={mode}
      data-palette={palette}
      data-ui-palette={palette}
      data-ui-design={design}
      data-studio-embedded="1"
      data-studio-native-host="1"
      lang={locale === 'en' ? 'en' : 'zh-CN'}
      onDoubleClickCapture={undefined}
    >
      <Suspense
        fallback={
          <div className="ohlao-embedded-loading">
            {locale === 'zh' ? '正在载入 AI 创作工作台…' : 'Loading AI Creative Studio…'}
          </div>
        }
      >
        <LazyNativeStudio key={`${userId ?? 'anon'}-${remountKey}`} nativeHost={nativeHost} />
      </Suspense>
    </div>
  )
}

export function StudioPage() {
  return <StudioContent />
}

export default StudioPage
