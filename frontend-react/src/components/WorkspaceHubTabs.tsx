/**
 * WorkspaceHubTabs — Unified top navigation tabs with GPU spring glide indicator:
 * 1. 模型中心 (Model Hub): 模型广场 | 可用渠道 | 渠道状态
 * 2. 账单清单 (Billing List): 我的订单 | 我的订阅
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Activity, CreditCard, LayoutGrid, Layers, ReceiptText } from 'lucide-react'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

function GlidingHubNav({
  ariaLabel,
  testId,
  activeKey,
  children,
}: {
  ariaLabel: string
  testId: string
  activeKey: string
  children: ReactNode
}) {
  const navRef = useRef<HTMLElement | null>(null)
  const [glide, setGlide] = useState<{ x: number; w: number; ready: boolean }>({
    x: 0,
    w: 0,
    ready: false,
  })

  useLayoutEffect(() => {
    const el = navRef.current
    if (!el) return
    const measure = () => {
      const activeEl = el.querySelector<HTMLElement>("[aria-current='page']")
      if (!activeEl) {
        setGlide((prev) => (prev.ready ? { ...prev, ready: false } : prev))
        return
      }
      const x = Math.round(activeEl.offsetLeft)
      const w = Math.round(activeEl.offsetWidth)
      setGlide((prev) => (prev.ready && prev.x === x && prev.w === w ? prev : { x, w, ready: w > 0 }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [activeKey])

  return (
    <div className="pearl-hub-tabs-bar">
      <nav
        ref={navRef}
        className="pearl-hub-tabs"
        data-glide={glide.ready ? 'true' : undefined}
        aria-label={ariaLabel}
        data-testid={testId}
      >
        <span
          className="pearl-hub-tabs-glide"
          data-ready={glide.ready ? 'true' : undefined}
          aria-hidden="true"
          style={{
            width: `${glide.w}px`,
            transform: `translate3d(${glide.x}px, 0, 0)`,
          }}
        />
        {children}
      </nav>
    </div>
  )
}

export function ModelHubTabs() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const location = useLocation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const publicSettings = useAppStore((s) => s.publicSettings)

  if (!isAuthenticated) return null

  const items: Array<{ path: string; label: string; icon: 'plaza' | 'channels' | 'monitor' }> = []
  if (publicSettings?.model_plaza_enabled !== false) {
    items.push({ path: '/model-plaza', label: t('nav.modelPlaza'), icon: 'plaza' })
  }
  if (publicSettings?.available_channels_enabled !== false) {
    items.push({ path: '/available-channels', label: t('availableChannels.title'), icon: 'channels' })
  }
  if (publicSettings?.channel_monitor_enabled !== false) {
    items.push({ path: '/monitor', label: t('nav.channelStatus'), icon: 'monitor' })
  }
  if (items.length < 2) return null

  return (
    <GlidingHubNav
      ariaLabel={isZh ? '模型中心切换' : 'Model Hub views'}
      testId="model-hub-tabs"
      activeKey={location.pathname}
    >
      {items.map((item) => {
        const active =
          location.pathname === item.path ||
          location.pathname.startsWith(`${item.path}/`) ||
          (item.path === '/model-plaza' && location.pathname === '/catalog')
        return (
          <PlaneLink
            key={item.path}
            to={item.path}
            className={`pearl-hub-tab${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {item.icon === 'plaza' ? (
              <LayoutGrid size={14} aria-hidden="true" />
            ) : item.icon === 'channels' ? (
              <Layers size={14} aria-hidden="true" />
            ) : (
              <Activity size={14} aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </PlaneLink>
        )
      })}
    </GlidingHubNav>
  )
}

export function BillingHubTabs() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const location = useLocation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const paymentEnabled = useAppStore((s) => s.paymentEnabled)
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled) && !isSubsite

  if (!isAuthenticated) return null

  const items: Array<{ path: string; label: string; icon: 'orders' | 'subs' }> = []
  if (paymentEnabled) {
    items.push({ path: '/orders', label: t('nav.myOrders'), icon: 'orders' })
  }
  if (subscriptionEnabled) {
    items.push({ path: '/subscriptions', label: t('userSubscriptions.title'), icon: 'subs' })
  }
  if (items.length < 2) return null

  return (
    <GlidingHubNav
      ariaLabel={isZh ? '账单清单切换' : 'Billing views'}
      testId="billing-hub-tabs"
      activeKey={location.pathname}
    >
      {items.map((item) => {
        const active =
          location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
        return (
          <PlaneLink
            key={item.path}
            to={item.path}
            className={`pearl-hub-tab${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {item.icon === 'orders' ? (
              <ReceiptText size={14} aria-hidden="true" />
            ) : (
              <CreditCard size={14} aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </PlaneLink>
        )
      })}
    </GlidingHubNav>
  )
}
