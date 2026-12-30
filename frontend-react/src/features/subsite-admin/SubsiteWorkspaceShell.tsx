import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router'
import { Globe, RefreshCw } from 'lucide-react'
import { UiBadge, useToast } from '@ai-design-system/react/primitives'
import { useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'
import {
  isApiError,
  subsiteAdminDomain,
  type SubsiteOwnerOverview,
  type SubsiteSelfOperatedOwnerOverview,
} from '@/api/domains/subsiteAdmin'

export interface SubsiteWorkspaceContextValue {
  loading: boolean
  notOwner: boolean
  overview: SubsiteOwnerOverview | null
  selfOperatedOverview: SubsiteSelfOperatedOwnerOverview | null
  isReadOnly: boolean
  loadOverview: (withSelfOperated?: boolean) => Promise<SubsiteOwnerOverview | null>
  setOverviewDirect: (updater: (prev: SubsiteOwnerOverview | null) => SubsiteOwnerOverview | null) => void
  subsiteStatusLabel: (status: string) => string
  domainStatusLabel: (status: string) => string
  certStatusLabel: (status: string) => string
  userStatusLabel: (status: string) => string
  ledgerSourceLabel: (sourceType: string) => string
  ledgerStatusLabel: (status: string) => string
  redeemStatusLabel: (status: string) => string
  orderStatusLabel: (status: string) => string
  orderTypeLabel: (orderType: string) => string
  paymentTypeLabel: (paymentType: string) => string
  announcementStatusLabel: (status: string) => string
  announcementNotifyLabel: (mode: string) => string
}

const SubsiteWorkspaceContext = createContext<SubsiteWorkspaceContextValue | null>(null)

export function formatMoney(val: number | undefined | null, decimals = 2): string {
  const num = Number(val ?? 0)
  const safe = Number.isFinite(num) ? num : 0
  return `$${safe.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`
}

export function formatCommission(val: number | undefined | null): string {
  const num = Number(val ?? 0)
  if (!Number.isFinite(num)) return '$0.00'
  if (Math.abs(num) > 0 && Math.abs(num) < 0.01) {
    return `$${num.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`
  }
  return `$${num.toFixed(2)}`
}

export function formatSubsiteDateTime(raw?: string | null): string {
  if (!raw) return '—'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleString()
}

export function extractErrorText(err: unknown, fallback: string): string {
  if (isApiError(err)) return err.message || fallback
  if (err instanceof Error && err.message) return err.message
  return fallback
}

export function extractErrorCode(err: unknown): string {
  if (isApiError(err)) return String(err.response?.data?.code ?? err.code ?? '')
  return ''
}

export function useSubsiteWorkspace(): SubsiteWorkspaceContextValue {
  const ctx = useContext(SubsiteWorkspaceContext)
  if (!ctx) {
    throw new Error('useSubsiteWorkspace must be used inside SubsiteWorkspaceShell')
  }
  return ctx
}

export function SubsiteWorkspaceShell({
  pageTitle,
  actions,
  onRefresh,
  children,
}: {
  pageTitle: string
  actions?: ReactNode
  onRefresh?: () => Promise<void> | void
  children: ReactNode
}) {
  const { t, locale } = useLocale()
  const toast = useToast()
  const location = useLocation()
  const isSubsite = useAppStore((s) => Boolean(s.publicSettings?.is_subsite))
  const selfApplyEnabled = useAppStore((s) => Boolean(s.publicSettings?.subsite_self_apply_enabled))

  const [loading, setLoading] = useState(true)
  const [notOwner, setNotOwner] = useState(false)
  const [overview, setOverview] = useState<SubsiteOwnerOverview | null>(null)
  const [selfOperatedOverview, setSelfOperatedOverview] = useState<SubsiteSelfOperatedOwnerOverview | null>(null)

  const loadOverview = useCallback(
    async (withSelfOperated = true): Promise<SubsiteOwnerOverview | null> => {
      setLoading(true)
      setNotOwner(false)
      try {
        const data = await subsiteAdminDomain.getOverview()
        setOverview(data)
        if (withSelfOperated) {
          try {
            const so = await subsiteAdminDomain.getSelfOperatedOverview()
            setSelfOperatedOverview(so)
          } catch {
            setSelfOperatedOverview(null)
          }
        }
        return data
      } catch (err) {
        const status = isApiError(err) ? err.status : 0
        const code = extractErrorCode(err)
        if (status === 403 || code === 'SUBSITE_OWNER_REQUIRED') {
          setNotOwner(true)
          setOverview(null)
          setSelfOperatedOverview(null)
        } else {
          toast.notify({
            tone: 'danger',
            title: extractErrorText(err, locale === 'zh' ? '加载分站概览失败' : 'Failed to load subsite overview'),
          })
        }
        return null
      } finally {
        setLoading(false)
      }
    },
    [locale, toast],
  )

  useEffect(() => {
    void loadOverview(true)
  }, [loadOverview])

  const handleRefresh = useCallback(async () => {
    if (onRefresh) {
      await onRefresh()
    } else {
      await loadOverview(true)
    }
  }, [loadOverview, onRefresh])

  const headerActions = useMemo(
    () => (
      <div className="subsite-header-actions">
        {actions}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={loading}
          onClick={() => void handleRefresh()}
        >
          <RefreshCw size={14} className={loading ? 'pearl-payment-spinner' : undefined} />
          <span>{t('subsite.common.refresh')}</span>
        </button>
      </div>
    ),
    [actions, handleRefresh, loading, t],
  )

  useWorkspaceHeader(pageTitle || t('subsite.workspace.title'), headerActions)

  const labels = useMemo(() => {
    const subsiteStatusLabel = (status: string) => {
      if (status === 'active') return t('subsite.common.active')
      if (status === 'pending') return t('subsite.common.pending')
      if (status === 'suspended') return t('subsite.common.suspended')
      if (status === 'closed') return t('subsite.common.closed')
      return status
    }
    const domainStatusLabel = (status: string) => {
      if (status === 'active') return t('subsite.common.active')
      if (status === 'pending_dns') return t('subsite.common.pendingDns')
      if (status === 'dns_verified') return t('subsite.common.dnsVerified')
      if (status === 'disabled') return t('subsite.common.disabled')
      if (status === 'revoked') return t('subsite.common.revoked')
      return status
    }
    const certStatusLabel = (status: string) => {
      if (status === 'active') return t('subsite.common.active')
      if (status === 'pending_dns') return t('subsite.common.pendingDns')
      if (status === 'pending_cert') return t('subsite.workspace.domains.certPending')
      if (status === 'error') return t('subsite.workspace.domains.certError')
      return status
    }
    const userStatusLabel = (status: string) => {
      if (status === 'active') return t('subsite.common.active')
      if (status === 'disabled') return t('subsite.common.disabled')
      return status
    }
    const ledgerSourceLabel = (sourceType: string) => {
      const key = `subsite.workspace.wallet.sourceLabels.${sourceType}`
      const translated = t(key)
      return translated === key ? sourceType : translated
    }
    const ledgerStatusLabel = (status: string) => {
      if (!status) return ''
      const key = `subsite.workspace.wallet.ledgerStatuses.${status}`
      const translated = t(key)
      return translated === key ? status : translated
    }
    const redeemStatusLabel = (status: string) => {
      if (status === 'unused') return t('subsite.workspace.redeem.statusUnused')
      if (status === 'used') return t('subsite.workspace.redeem.statusUsed')
      if (status === 'disabled') return t('subsite.workspace.redeem.statusDisabled')
      if (status === 'expired') return t('subsite.workspace.redeem.statusExpired')
      return status
    }
    const orderStatusLabel = (status: string) => {
      const s = (status || '').toUpperCase()
      const map: Record<string, string> = {
        PENDING: 'payment.status.pending',
        PAID: 'payment.status.paid',
        RECHARGING: 'payment.status.recharging',
        COMPLETED: 'payment.status.completed',
        EXPIRED: 'payment.status.expired',
        CANCELLED: 'payment.status.cancelled',
        CANCELED: 'payment.status.cancelled',
        FAILED: 'payment.status.failed',
        REFUND_REQUESTED: 'payment.status.refund_requested',
        REFUNDING: 'payment.status.refunding',
        REFUND_PENDING: 'payment.status.refund_pending',
        REFUNDED: 'payment.status.refunded',
        PARTIALLY_REFUNDED: 'payment.status.partially_refunded',
        REFUND_FAILED: 'payment.status.refund_failed',
      }
      const key = map[s]
      return key ? t(key) : status
    }
    const orderTypeLabel = (orderType: string) => {
      if (orderType === 'balance') return t('subsite.workspace.orders.typeBalance')
      if (orderType === 'subscription') return t('subsite.workspace.orders.typeSubscription')
      return orderType
    }
    const paymentTypeLabel = (paymentType: string) => {
      const p = (paymentType || '').toLowerCase()
      if (p === 'alipay') return t('subsite.workspace.orders.payAlipay')
      if (p === 'wxpay' || p === 'wechat') return t('subsite.workspace.orders.payWxpay')
      if (p === 'stripe') return t('subsite.workspace.orders.payStripe')
      if (p === 'easypay') return t('subsite.workspace.orders.payEasypay')
      return paymentType
    }
    const announcementStatusLabel = (status: string) => {
      if (status === 'draft') return t('subsite.workspace.announcements.statusDraft')
      if (status === 'active') return t('subsite.workspace.announcements.statusActive')
      if (status === 'archived') return t('subsite.workspace.announcements.statusArchived')
      return status
    }
    const announcementNotifyLabel = (mode: string) => {
      if (mode === 'silent') return t('subsite.workspace.announcements.notifySilent')
      if (mode === 'popup') return t('subsite.workspace.announcements.notifyPopup')
      return mode
    }
    return {
      subsiteStatusLabel,
      domainStatusLabel,
      certStatusLabel,
      userStatusLabel,
      ledgerSourceLabel,
      ledgerStatusLabel,
      redeemStatusLabel,
      orderStatusLabel,
      orderTypeLabel,
      paymentTypeLabel,
      announcementStatusLabel,
      announcementNotifyLabel,
    }
  }, [t])

  const navItems = useMemo(
    () => [
      { to: '/subsite-admin/overview', label: t('nav.subsiteOverview') },
      { to: '/subsite-admin/site', label: t('nav.subsiteSite') },
      { to: '/subsite-admin/channels', label: t('nav.subsiteChannels') },
      { to: '/subsite-admin/users', label: t('nav.subsiteUsers') },
      { to: '/subsite-admin/finance', label: t('nav.subsiteFinance') },
      { to: '/subsite-admin/support', label: t('nav.subsiteSupport') },
    ],
    [t],
  )

  const ctxValue = useMemo<SubsiteWorkspaceContextValue>(
    () => ({
      loading,
      notOwner,
      overview,
      selfOperatedOverview,
      isReadOnly: overview?.subsite.status !== 'active',
      loadOverview,
      setOverviewDirect: setOverview,
      ...labels,
    }),
    [labels, loadOverview, loading, notOwner, overview, selfOperatedOverview],
  )

  return (
    <SubsiteWorkspaceContext.Provider value={ctxValue}>
      <div className="subsite-workspace">
        {loading && !overview && !notOwner ? (
          <div className="subsite-stack" role="status" aria-label={t('subsite.common.loading')}>
            <div className="subsite-kpi-grid">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="pearl-account-surface subsite-pad subsite-skeleton" />
              ))}
            </div>
            <div className="pearl-account-surface subsite-pad subsite-skeleton is-tall" />
          </div>
        ) : notOwner ? (
          <section className="pearl-account-surface subsite-empty-owner">
            <div className="subsite-empty-icon">
              <Globe size={24} />
            </div>
            <h2>{t('subsite.workspace.notOwnerTitle')}</h2>
            <p>{t('subsite.workspace.notOwnerDesc')}</p>
            {!isSubsite && selfApplyEnabled ? (
              <PlaneLink to="/subsite-apply" className="btn btn-primary">
                {t('subsite.workspace.goApply')}
              </PlaneLink>
            ) : null}
          </section>
        ) : overview && overview.subsite ? (
          <>
            {overview.subsite.status !== 'active' ? (
              <div className="subsite-banner is-warning" role="alert">
                {t('subsite.workspace.overview.suspendedBanner')}
              </div>
            ) : null}

            <div className="subsite-kpi-grid">
              <div className="wallet-card subsite-commission-card">
                <span className="subsite-kpi-label">{t('subsite.workspace.overview.availableWallet')}</span>
                <strong className="subsite-kpi-value font-mono">
                  {formatCommission(overview.wallet?.available_commission ?? 0)}
                </strong>
                <span className="subsite-kpi-sub font-mono">
                  {t('subsite.workspace.wallet.frozen')}: {formatCommission(overview.wallet?.frozen_commission ?? 0)}
                </span>
              </div>

              <div className="pearl-account-surface subsite-kpi-card">
                <span className="subsite-kpi-label">{t('subsite.workspace.overview.status')}</span>
                <div className="subsite-kpi-row">
                  <UiBadge tone={overview.subsite.status === 'active' ? 'success' : 'warning'} variant="dot">
                    {labels.subsiteStatusLabel(overview.subsite.status)}
                  </UiBadge>
                </div>
                <span className="subsite-kpi-sub font-mono">
                  {t('subsite.workspace.overview.discountRate')}: {(overview.subsite.discount_rate ?? 1).toFixed(2)}x
                </span>
              </div>

              <div className="pearl-account-surface subsite-kpi-card">
                <span className="subsite-kpi-label">{t('subsite.workspace.overview.activeDomains')}</span>
                <strong className="subsite-kpi-value font-mono">
                  {overview.active_domains ?? 0} / {(overview.domains ?? []).length}
                </strong>
                <span className="subsite-kpi-sub">{overview.subsite.site_name || '—'}</span>
              </div>

              <div className="pearl-account-surface subsite-kpi-card">
                <span className="subsite-kpi-label">{t('subsite.workspace.overview.usersCount')}</span>
                <strong className="subsite-kpi-value font-mono">{overview.user_count ?? 0}</strong>
                <span className="subsite-kpi-sub">
                  {overview.subsite.rebate_mode === 'hybrid'
                    ? t('subsite.common.hybrid')
                    : t('subsite.common.spreadOnly')}
                </span>
              </div>
            </div>

            <nav className="subsite-subnav" aria-label={t('subsite.workspace.title')}>
              {navItems.map((item) => {
                const active = location.pathname === item.to
                return (
                  <PlaneLink
                    key={item.to}
                    to={item.to}
                    className={`subsite-subnav-link${active ? ' is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                  >
                    {item.label}
                  </PlaneLink>
                )
              })}
            </nav>

            {children}
          </>
        ) : null}
      </div>
    </SubsiteWorkspaceContext.Provider>
  )
}
