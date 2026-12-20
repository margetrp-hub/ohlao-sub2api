import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import subsiteAdminAPI, {
  type SubsiteOwnerOverview,
  type SubsiteSelfOperatedOwnerOverview,
} from '@/api/subsiteAdmin'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const loading = ref(false)
const notOwner = ref(false)
const overview = ref<SubsiteOwnerOverview | null>(null)
const selfOperatedOverview = ref<SubsiteSelfOperatedOwnerOverview | null>(null)

export function resetSubsiteWorkspaceState(): void {
  loading.value = false
  notOwner.value = false
  overview.value = null
  selfOperatedOverview.value = null
}

export function useSubsiteWorkspace() {
  const { t } = useI18n()
  const appStore = useAppStore()

  const isReadOnly = computed(() => overview.value?.subsite.status !== 'active')

  async function refreshSelfOperatedOverview(): Promise<void> {
    if (typeof subsiteAdminAPI.getSelfOperatedOverview !== 'function') {
      selfOperatedOverview.value = null
      return
    }
    try {
      selfOperatedOverview.value = await subsiteAdminAPI.getSelfOperatedOverview()
    } catch {
      // Keep non-fatal fallback if user is not an owner or endpoint returns unavailable
      selfOperatedOverview.value = null
    }
  }

  async function loadOverview(withSelfOperated = true): Promise<void> {
    loading.value = true
    notOwner.value = false
    try {
      const data = await subsiteAdminAPI.getOverview()
      overview.value = data
      if (withSelfOperated) {
        await refreshSelfOperatedOverview()
      }
    } catch (err: unknown) {
      const resp = (err as { response?: { status?: number; data?: { code?: string } } })?.response
      if (resp?.status === 403 || resp?.data?.code === 'SUBSITE_OWNER_REQUIRED') {
        notOwner.value = true
        overview.value = null
        selfOperatedOverview.value = null
      } else {
        appStore.showError(extractApiErrorMessage(err, 'Failed to load subsite overview'))
      }
    } finally {
      loading.value = false
    }
  }

  function subsiteStatusLabel(status: string): string {
    if (status === 'active') return t('subsite.common.active')
    if (status === 'pending') return t('subsite.common.pending')
    if (status === 'suspended') return t('subsite.common.suspended')
    if (status === 'closed') return t('subsite.common.closed')
    return status
  }

  function domainStatusLabel(status: string): string {
    if (status === 'active') return t('subsite.common.active')
    if (status === 'pending_dns') return t('subsite.common.pendingDns')
    if (status === 'dns_verified') return t('subsite.common.dnsVerified')
    if (status === 'disabled') return t('subsite.common.disabled')
    if (status === 'revoked') return t('subsite.common.revoked')
    return status
  }

  function certStatusLabel(status: string): string {
    if (status === 'active') return t('subsite.common.active')
    if (status === 'pending_dns') return t('subsite.common.pendingDns')
    if (status === 'pending_cert') return t('subsite.workspace.domains.certPending')
    if (status === 'error') return t('subsite.workspace.domains.certError')
    return status
  }

  function userStatusLabel(status: string): string {
    if (status === 'active') return t('subsite.common.active')
    if (status === 'disabled') return t('subsite.common.disabled')
    return status
  }

  function ledgerSourceLabel(sourceType: string): string {
    const key = `subsite.workspace.wallet.sourceLabels.${sourceType}`
    const translated = t(key)
    return translated === key ? sourceType : translated
  }

  function ledgerStatusLabel(status: string): string {
    if (!status) return ''
    const key = `subsite.workspace.wallet.ledgerStatuses.${status}`
    const translated = t(key)
    return translated === key ? status : translated
  }

  function redeemStatusLabel(status: string): string {
    if (status === 'unused') return t('subsite.workspace.redeem.statusUnused')
    if (status === 'used') return t('subsite.workspace.redeem.statusUsed')
    if (status === 'disabled') return t('subsite.workspace.redeem.statusDisabled')
    if (status === 'expired') return t('subsite.workspace.redeem.statusExpired')
    return status
  }

  function orderStatusLabel(status: string): string {
    const s = (status || '').toUpperCase()
    const statusMap: Record<string, string> = {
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
    const key = statusMap[s]
    return key ? t(key) : status
  }

  function orderTypeLabel(orderType: string): string {
    if (orderType === 'balance') return t('subsite.workspace.orders.typeBalance')
    if (orderType === 'subscription') return t('subsite.workspace.orders.typeSubscription')
    return orderType
  }

  function paymentTypeLabel(paymentType: string): string {
    const p = (paymentType || '').toLowerCase()
    if (p === 'alipay') return t('subsite.workspace.orders.payAlipay')
    if (p === 'wxpay' || p === 'wechat') return t('subsite.workspace.orders.payWxpay')
    if (p === 'stripe') return t('subsite.workspace.orders.payStripe')
    if (p === 'easypay') return t('subsite.workspace.orders.payEasypay')
    return paymentType
  }

  function announcementStatusLabel(status: string): string {
    if (status === 'draft') return t('subsite.workspace.announcements.statusDraft')
    if (status === 'active') return t('subsite.workspace.announcements.statusActive')
    if (status === 'archived') return t('subsite.workspace.announcements.statusArchived')
    return status
  }

  function announcementNotifyLabel(mode: string): string {
    if (mode === 'silent') return t('subsite.workspace.announcements.notifySilent')
    if (mode === 'popup') return t('subsite.workspace.announcements.notifyPopup')
    return mode
  }

  return {
    loading,
    notOwner,
    overview,
    selfOperatedOverview,
    isReadOnly,
    loadOverview,
    refreshSelfOperatedOverview,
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
}
