/**
 * Native React 19 mount of OH! 薅乐马 3A 10-Floor Underground Compute Bunker.
 * Parity with StudioPage.tsx:
 * - Zero iframe & zero imperative DOM mount bridge (direct React 19 JSX tree)
 * - Automatic remount on account switch / logout (keyed by userId)
 * - Live CraftUI appearance/theme/locale propagation
 * - Workspace header Refresh & Fullscreen controls
 * - BunkerErrorBoundary crash isolation & inline recovery
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import type { BunkerNativeHostProps } from '@embedded-haolema/bunker/BunkerApp'
import { useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { useAppearanceStore } from '@/stores/appearance'
import { useAuthStore } from '@/stores/auth'

const LazyNativeBunker = lazy(async () => {
  const { BunkerApp, BunkerErrorBoundary } = await import('@embedded-haolema/bunker/BunkerApp')
  return {
    default: function NativeBunkerMount({
      nativeHost,
      onReset,
    }: {
      nativeHost: BunkerNativeHostProps
      onReset: () => void
    }) {
      return (
        <BunkerErrorBoundary locale={nativeHost.locale} onReset={onReset}>
          <BunkerApp nativeHost={nativeHost} />
        </BunkerErrorBoundary>
      )
    },
  }
})

export default function HaolemaBunkerView() {
  const { locale, t } = useLocale()
  const navigate = useNavigate()
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const userId = useAuthStore((s) => s.user?.id)

  const mode = useAppearanceStore((s) => s.mode)
  const palette = useAppearanceStore((s) => s.palette)
  const design = useAppearanceStore((s) => s.design)

  const hostRef = useRef<HTMLElement | null>(null)
  const [remountKey, setRemountKey] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  const handleRefresh = useCallback(() => {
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
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleRefresh}
          title={locale === 'zh' ? '重新同步算力地堡' : 'Refresh Bunker'}
        >
          <RefreshCw size={14} />
          <span>{locale === 'zh' ? '刷新' : 'Refresh'}</span>
        </button>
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
                ? '全屏游玩'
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
    [handleRefresh, handleToggleFullscreen, isFullscreen, locale],
  )

  useWorkspaceHeader(t('nav.haolema'), headerActions)

  const handleNavigate = useCallback(
    (path: string) => {
      void navigate(path)
    },
    [navigate],
  )

  const handleBalanceUpdated = useCallback(() => {
    void refreshUser().catch(() => undefined)
  }, [refreshUser])

  const nativeHost = useMemo<BunkerNativeHostProps>(
    () => ({
      nativeEmbedded: true,
      assetBase: '/game/assets/',
      skipDocumentTitle: true,
      theme: mode,
      locale: locale === 'en' ? 'en' : 'zh-CN',
      onBalanceUpdated: handleBalanceUpdated,
      onNavigate: handleNavigate,
    }),
    [handleBalanceUpdated, handleNavigate, locale, mode],
  )

  return (
    <section
      ref={hostRef}
      className="ohlao-bunker-root"
      aria-label={t('nav.haolema')}
      data-theme={mode}
      data-palette={palette}
      data-ui-palette={palette}
      data-ui-design={design}
      lang={locale === 'en' ? 'en' : 'zh-CN'}
    >
      <Suspense
        fallback={
          <div className="ohlao-embedded-loading">
            {locale === 'zh' ? '正在载入 3A 地下算力地堡…' : 'Loading 3A Compute Bunker…'}
          </div>
        }
      >
        <LazyNativeBunker
          key={`${userId ?? 'anon'}-${remountKey}`}
          nativeHost={nativeHost}
          onReset={handleRefresh}
        />
      </Suspense>
    </section>
  )
}
