/**
 * WorkspaceHubTabs — Unified top navigation tabs for consolidated workspace hubs:
 * 1. 模型中心 (Model Hub): 模型广场 | 可用渠道 | 渠道状态
 * 2. 账单清单 (Billing List): 我的订单 | 我的订阅
 */
import { useLocation } from 'react-router'
import { Activity, CreditCard, LayoutGrid, Layers, ReceiptText } from 'lucide-react'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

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
    <div className="pearl-hub-tabs-bar">
      <nav
        className="pearl-hub-tabs"
        aria-label={isZh ? '模型中心切换' : 'Model Hub views'}
        data-testid="model-hub-tabs"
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
      </nav>
    </div>
  )
}

export function BillingHubTabs() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const location = useLocation()
  const isSubsite = useAppStore((s) => s.isSubsite)
  const paymentEnabled = useAppStore((s) => s.paymentEnabled)
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled) && !isSubsite

  const items: Array<{ path: string; label: string; icon: 'orders' | 'subs' }> = []
  if (paymentEnabled) {
    items.push({ path: '/orders', label: t('nav.myOrders'), icon: 'orders' })
  }
  if (subscriptionEnabled) {
    items.push({ path: '/subscriptions', label: t('userSubscriptions.title'), icon: 'subs' })
  }
  if (items.length < 2) return null

  return (
    <div className="pearl-hub-tabs-bar">
      <nav
        className="pearl-hub-tabs"
        aria-label={isZh ? '账单清单切换' : 'Billing views'}
        data-testid="billing-hub-tabs"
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
      </nav>
    </div>
  )
}
