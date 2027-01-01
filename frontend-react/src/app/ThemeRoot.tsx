/**
 * ThemeRoot — root CraftUI <UiTheme> + <UiToastProvider> provider.
 * Applies shared Pearl appearance tokens, passes explicit `material` for
 * liquid/glass designs (preserves black-gold dark primary contrast), and
 * loads public settings once at startup.
 */
import { useEffect, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import {
  UiTheme,
  UiToastProvider,
  type UiLocale,
} from '@ai-design-system/react/primitives'
import type { Decoration, DesignStyle, FontFamily, Palette } from '@ai-design-system/tokens'
import { useLocale } from './useLocale'
import { AITroupeMascotDock } from '@/components/AITroupeMascotDock'
import { NetworkStatusBanner } from '@/components/NetworkStatusBanner'
import { useAppStore, type DevSubsiteTheme } from '@/stores/app'
import { useAppearanceStore } from '@/stores/appearance'
import { resolveBrandName, SITE_DEFAULTS } from '@/config/brand'

const DEV_THEMES: ReadonlyArray<{ id: DevSubsiteTheme; label: string }> = [
  { id: 'flagship', label: '旗舰' },
  { id: 'classic', label: '经典' },
  { id: 'terminal', label: '终端' },
  { id: 'editorial', label: '报刊' },
]

function DevSubsitePreviewBar() {
  const devSubsitePreview = useAppStore((s) => s.devSubsitePreview)
  const setDevSubsitePreview = useAppStore((s) => s.setDevSubsitePreview)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!import.meta.env.DEV || import.meta.env.VITEST) return
    const params = new URLSearchParams(location.search)
    if (!params.has('preview_subsite')) return
    const raw = (params.get('preview_subsite') || '').trim().toLowerCase()
    if (!raw || raw === '0' || raw === 'false' || raw === 'off' || raw === 'main') {
      setDevSubsitePreview(null)
    } else if (raw === 'classic' || raw === 'terminal' || raw === 'editorial') {
      setDevSubsitePreview(raw)
    } else {
      setDevSubsitePreview('flagship')
    }
  }, [location.search, setDevSubsitePreview])

  if (!import.meta.env.DEV || import.meta.env.VITEST || !devSubsitePreview) return null

  return (
    <div
      className="dev-subsite-bar"
      role="region"
      aria-label="分站预览切换条"
      style={{
        position: 'fixed',
        bottom: 14,
        right: 14,
        zIndex: 1800,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 6,
        padding: '6px 10px',
        borderRadius: 999,
        border: '1px solid var(--border)',
        background: 'color-mix(in srgb, var(--surface) 90%, transparent)',
        backdropFilter: 'blur(16px)',
        boxShadow: '0 10px 28px rgba(0,0,0,0.18)',
        fontSize: 'var(--fs-sm)',
        color: 'var(--text)',
      }}
    >
      <span style={{ fontWeight: 600, color: 'var(--accent)', paddingInline: 4 }}>分站预览</span>
      {DEV_THEMES.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => setDevSubsitePreview(item.id)}
          style={{
            padding: '3px 8px',
            borderRadius: 999,
            border: '1px solid var(--border)',
            background: devSubsitePreview === item.id ? 'var(--accent)' : 'transparent',
            color: devSubsitePreview === item.id ? 'var(--on-accent, #fff)' : 'var(--text)',
            cursor: 'pointer',
            fontSize: 'var(--fs-xs)',
          }}
        >
          {item.label}
        </button>
      ))}
      <span style={{ opacity: 0.35 }}>|</span>
      {[
        ['/', '首页'],
        ['/login', '登录'],
        ['/model-plaza', '广场'],
        ['/keys', '密钥'],
        ['/purchase', '充值'],
      ].map(([p, label]) => (
        <button
          key={p}
          type="button"
          onClick={() => void navigate(p)}
          style={{
            padding: '2px 6px',
            border: 0,
            background: 'transparent',
            color: location.pathname === p ? 'var(--accent)' : 'var(--muted)',
            fontWeight: location.pathname === p ? 600 : 400,
            cursor: 'pointer',
            fontSize: 'var(--fs-xs)',
          }}
        >
          {label}
        </button>
      ))}
      <button
        type="button"
        onClick={() => setDevSubsitePreview(null)}
        style={{
          padding: '3px 8px',
          borderRadius: 999,
          border: '1px solid var(--border)',
          background: 'var(--surface-soft)',
          color: 'var(--text)',
          cursor: 'pointer',
          fontSize: 'var(--fs-xs)',
        }}
      >
        退回主站
      </button>
    </div>
  )
}

const ROUTE_TITLE_MAP: ReadonlyArray<{ prefix: string; zh: string; en: string }> = [
  { prefix: '/dashboard', zh: '仪表盘', en: 'Dashboard' },
  { prefix: '/keys/connect', zh: '接入指引', en: 'Connect Guide' },
  { prefix: '/keys', zh: 'API 密钥', en: 'API Keys' },
  { prefix: '/model-plaza', zh: '模型广场', en: 'Model Plaza' },
  { prefix: '/catalog', zh: '模型广场', en: 'Model Catalog' },
  { prefix: '/available-channels', zh: '可用渠道', en: 'Available Channels' },
  { prefix: '/monitor', zh: '渠道状态', en: 'Channel Status' },
  { prefix: '/usage', zh: '用量统计', en: 'Usage' },
  { prefix: '/key-usage', zh: '密钥查询', en: 'Key Usage' },
  { prefix: '/purchase', zh: '充值与订阅', en: 'Top Up & Plans' },
  { prefix: '/orders', zh: '账单清单', en: 'Orders' },
  { prefix: '/subscriptions', zh: '我的订阅', en: 'Subscriptions' },
  { prefix: '/redeem', zh: '兑换码', en: 'Redeem' },
  { prefix: '/payment/', zh: '支付确认', en: 'Payment' },
  { prefix: '/studio', zh: 'AI 创作台', en: 'AI Studio' },
  { prefix: '/batch-image', zh: '批量出图', en: 'Batch Image' },
  { prefix: '/activities', zh: '活动中心', en: 'Activities' },
  { prefix: '/affiliate', zh: '推广返佣', en: 'Affiliate' },
  { prefix: '/tickets', zh: '工单中心', en: 'Tickets' },
  { prefix: '/team', zh: '企业团队', en: 'Team Workspace' },
  { prefix: '/subsite-apply', zh: '申请开通分站', en: 'Apply Subsite' },
  { prefix: '/subsite-admin', zh: '分站工作台', en: 'Subsite Console' },
  { prefix: '/settings/mcp', zh: 'MCP 接入', en: 'MCP Access' },
  { prefix: '/profile', zh: '个人资料', en: 'Profile' },
  { prefix: '/docs', zh: '使用文档', en: 'Documentation' },
  { prefix: '/image', zh: '生图画廊', en: 'Image Showcase' },
  { prefix: '/video', zh: '视频画廊', en: 'Video Showcase' },
  { prefix: '/login', zh: '登录', en: 'Sign In' },
  { prefix: '/register', zh: '注册', en: 'Sign Up' },
  { prefix: '/forgot-password', zh: '找回密码', en: 'Forgot Password' },
  { prefix: '/reset-password', zh: '重置密码', en: 'Reset Password' },
  { prefix: '/oauth/mcp/authorize', zh: 'MCP 授权确认', en: 'Authorize MCP' },
]

function resolveRoutePageTitle(pathname: string, locale: 'zh' | 'en'): string {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (clean === '/' || clean === '/home') return ''
  for (const entry of ROUTE_TITLE_MAP) {
    if (clean === entry.prefix || clean.startsWith(`${entry.prefix}/`) || (entry.prefix.endsWith('/') && clean.startsWith(entry.prefix))) {
      return locale === 'zh' ? entry.zh : entry.en
    }
  }
  return ''
}

export function ThemeRoot({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  const location = useLocation()
  const fetchPublicSettings = useAppStore((s) => s.fetchPublicSettings)
  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const mode = useAppearanceStore((s) => s.mode)
  const design = useAppearanceStore((s) => s.design)
  const palette = useAppearanceStore((s) => s.palette)
  const decoration = useAppearanceStore((s) => s.decoration)
  const glassVariant = useAppearanceStore((s) => s.glassVariant)
  const transparency = useAppearanceStore((s) => s.transparency)
  const density = useAppearanceStore((s) => s.density)
  const font = useAppearanceStore((s) => s.font)
  const applyToRoot = useAppearanceStore((s) => s.applyToRoot)

  useEffect(() => {
    applyToRoot()
    void fetchPublicSettings()
  }, [applyToRoot, fetchPublicSettings])

  // Keep browser tab title and favicon dynamically synced with current route & backend public settings
  useEffect(() => {
    if (typeof document === 'undefined') return
    const displayBrand = resolveBrandName(siteName, undefined, isSubsite)
    const routeTitle = resolveRoutePageTitle(location.pathname, locale)
    if (routeTitle) {
      document.title = `${routeTitle} · ${displayBrand}`
    } else {
      const subtitle = String(publicSettings?.site_subtitle || '').trim() || SITE_DEFAULTS.brandSubtitle
      document.title = subtitle && !displayBrand.includes(subtitle)
        ? `${displayBrand} - ${subtitle}`
        : displayBrand
    }
    if (siteLogo) {
      const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
      if (iconLink) iconLink.href = siteLogo
    }
  }, [isSubsite, locale, location.pathname, publicSettings?.site_subtitle, siteLogo, siteName])

  const uiLocale: UiLocale = locale === 'zh' ? 'zh-CN' : 'en-US'
  const forceGlass = design === 'ios' || design === 'glass' || palette === 'liquid-glass'
  const material = design === 'ios' || palette === 'liquid-glass' ? 'liquid' : design === 'glass' ? 'glass' : undefined

  return (
    <UiTheme
      mode={mode}
      design={design as DesignStyle}
      palette={palette as Palette}
      material={material}
      density={density}
      font={font as FontFamily}
      glassVariant={glassVariant}
      transparency={transparency}
      forceGlass={forceGlass}
      decoration={(decoration === 'auto' ? undefined : decoration) as Decoration | undefined}
      locale={uiLocale}
    >
      <UiToastProvider>
        <NetworkStatusBanner />
        {children}
        <AITroupeMascotDock />
        <DevSubsitePreviewBar />
      </UiToastProvider>
    </UiTheme>
  )
}
