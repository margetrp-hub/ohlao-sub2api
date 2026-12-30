/**
 * Vue Router configuration for Sub2API Admin & Setup plane.
 *
 * All C-side routes (/, /home, /dashboard, /keys, /usage, /model-plaza, /docs,
 * /subsite-admin/*, /studio, /activities/*, /purchase, /login, etc.) live
 * permanently on the React 19 SPA (`frontend-react/`).
 * Vue 3 exclusively owns `/admin/*` and `/setup*`; any navigation leaving those
 * prefixes performs a full-page handoff to the React 19 plane.
 */

import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useAdminComplianceStore } from '@/stores/adminCompliance'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useNavigationLoadingState } from '@/composables/useNavigationLoading'
import { useRoutePrefetch, installLinkIntentPrefetch } from '@/composables/useRoutePrefetch'
import { getSetupStatus } from '@/api/setup'
import { resolveCompletedSetupRedirectPath } from './setupRedirect'
import { installPearlNavigationFeedback } from '@/ui/pearl/motion/pageMotion'
import { initI18n } from '@/i18n'
import {
  getMatchingRestrictedRouteRules,
  isFeatureFlagEnabled,
  isRouteHiddenInSimpleMode,
  matchesRoutePrefix,
} from '@/utils/featureFlags'

export function isVueOwnedRoutePath(path: string): boolean {
  const lower = (path || '/').toLowerCase()
  return (
    lower === '/admin' ||
    lower.startsWith('/admin/') ||
    lower === '/setup' ||
    lower.startsWith('/setup/')
  )
}

function handoffToReactPlane(target: string, replace = false): void {
  if (typeof window === 'undefined') return
  if (replace) {
    window.location.replace(target)
  } else {
    window.location.assign(target)
  }
}

/**
 * Route definitions (Setup + Admin only)
 */
const routes: RouteRecordRaw[] = [
  // ==================== Setup Routes ====================
  {
    path: '/setup',
    name: 'Setup',
    component: () => import('@/views/setup/SetupWizardView.vue'),
    meta: {
      requiresAuth: false,
      title: 'Setup',
    },
  },

  // ==================== Admin Routes ====================
  {
    path: '/admin',
    redirect: '/admin/dashboard',
  },
  {
    path: '/admin/dashboard',
    name: 'AdminDashboard',
    component: () => import('@/views/admin/DashboardView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Admin Dashboard',
      titleKey: 'admin.dashboard.title',
      descriptionKey: 'admin.dashboard.description',
    },
  },
  {
    path: '/admin/ops',
    name: 'AdminOps',
    component: () => import('@/views/admin/ops/OpsDashboard.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Ops Monitoring',
      titleKey: 'admin.ops.title',
      descriptionKey: 'admin.ops.description',
    },
  },
  {
    path: '/admin/audit-logs',
    name: 'AdminAuditLogs',
    component: () => import('@/views/admin/AuditLogView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Audit Logs',
      titleKey: 'admin.audit.title',
      descriptionKey: 'admin.audit.description',
    },
  },
  {
    path: '/admin/users',
    name: 'AdminUsers',
    component: () => import('@/views/admin/UsersView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'User Management',
      titleKey: 'admin.users.title',
      descriptionKey: 'admin.users.description',
    },
  },
  {
    path: '/admin/groups',
    name: 'AdminGroups',
    component: () => import('@/views/admin/GroupsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Group Management',
      titleKey: 'admin.groups.title',
      descriptionKey: 'admin.groups.description',
    },
  },
  {
    path: '/admin/channels',
    redirect: '/admin/channels/pricing',
  },
  {
    path: '/admin/channels/pricing',
    name: 'AdminChannels',
    component: () => import('@/views/admin/ChannelsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Channel Management',
      titleKey: 'admin.channels.title',
      descriptionKey: 'admin.channels.description',
    },
  },
  {
    path: '/admin/channels/monitor',
    name: 'AdminChannelMonitor',
    component: () => import('@/views/admin/ChannelMonitorView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Channel Monitor',
      titleKey: 'admin.channelMonitor.title',
      descriptionKey: 'admin.channelMonitor.description',
    },
  },
  {
    path: '/admin/subscriptions',
    name: 'AdminSubscriptions',
    component: () => import('@/views/admin/SubscriptionsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Subscription Management',
      titleKey: 'admin.subscriptions.title',
      descriptionKey: 'admin.subscriptions.description',
    },
  },
  {
    path: '/admin/accounts',
    name: 'AdminAccounts',
    component: () => import('@/views/admin/AccountsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Account Management',
      titleKey: 'admin.accounts.title',
      descriptionKey: 'admin.accounts.description',
    },
  },
  {
    path: '/admin/account-health',
    name: 'AdminAccountHealth',
    component: () => import('@/views/admin/AccountHealthView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Account Health',
      titleKey: 'admin.accountHealth.title',
      descriptionKey: 'admin.accountHealth.description',
    },
  },
  {
    path: '/admin/plugins',
    name: 'AdminPlugins',
    component: () => import('@/views/admin/PluginsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Plugin Management',
      titleKey: 'admin.plugins.title',
      descriptionKey: 'admin.plugins.description',
    },
  },
  {
    path: '/admin/announcements',
    name: 'AdminAnnouncements',
    component: () => import('@/views/admin/AnnouncementsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Announcements',
      titleKey: 'admin.announcements.title',
      descriptionKey: 'admin.announcements.description',
    },
  },
  {
    path: '/admin/proxies',
    name: 'AdminProxies',
    component: () => import('@/views/admin/ProxiesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Proxy Management',
      titleKey: 'admin.proxies.title',
      descriptionKey: 'admin.proxies.description',
    },
  },
  {
    path: '/admin/redeem',
    name: 'AdminRedeem',
    component: () => import('@/views/admin/RedeemView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Redeem Code Management',
      titleKey: 'admin.redeem.title',
      descriptionKey: 'admin.redeem.description',
    },
  },
  {
    path: '/admin/promo-codes',
    name: 'AdminPromoCodes',
    component: () => import('@/views/admin/PromoCodesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Promo Code Management',
      titleKey: 'admin.promo.title',
      descriptionKey: 'admin.promo.description',
    },
  },
  {
    path: '/admin/settings',
    name: 'AdminSettings',
    component: () => import('@/views/admin/SettingsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'System Settings',
      titleKey: 'admin.settings.title',
      descriptionKey: 'admin.settings.description',
    },
  },
  {
    path: '/admin/risk-control',
    name: 'AdminRiskControl',
    component: () => import('@/views/admin/RiskControlView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Risk Control',
      titleKey: 'admin.riskControl.title',
      descriptionKey: 'admin.riskControl.description',
      requiresRiskControl: true,
    },
  },
  {
    path: '/admin/prompt-audit',
    name: 'AdminPromptAudit',
    component: () => import('@/features/prompt-audit/PromptAuditView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Prompt Audit',
      titleKey: 'admin.promptAudit.title',
      descriptionKey: 'admin.promptAudit.description',
      requiresRiskControl: true,
    },
  },
  {
    path: '/admin/usage',
    name: 'AdminUsage',
    component: () => import('@/views/admin/UsageView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Usage Records',
      titleKey: 'admin.usage.title',
      descriptionKey: 'admin.usage.description',
    },
  },
  {
    path: '/admin/affiliates',
    redirect: '/admin/affiliates/invites',
  },
  {
    path: '/admin/affiliates/invites',
    name: 'AdminAffiliateInvites',
    component: () => import('@/views/admin/affiliates/AdminAffiliateInvitesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Affiliate Invite Records',
      titleKey: 'nav.affiliateInviteRecords',
      descriptionKey: 'admin.affiliates.invitesDescription',
    },
  },
  {
    path: '/admin/affiliates/rebates',
    name: 'AdminAffiliateRebates',
    component: () => import('@/views/admin/affiliates/AdminAffiliateRebatesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Affiliate Rebate Records',
      titleKey: 'nav.affiliateRebateRecords',
      descriptionKey: 'admin.affiliates.rebatesDescription',
    },
  },
  {
    path: '/admin/affiliates/transfers',
    name: 'AdminAffiliateTransfers',
    component: () => import('@/views/admin/affiliates/AdminAffiliateTransfersView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Affiliate Transfer Records',
      titleKey: 'nav.affiliateTransferRecords',
      descriptionKey: 'admin.affiliates.transfersDescription',
    },
  },
  {
    path: '/admin/subsites',
    name: 'AdminSubsites',
    component: () => import('@/views/admin/SubsitesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Subsites',
      titleKey: 'nav.subsites',
    },
  },
  {
    path: '/admin/tickets',
    name: 'AdminTickets',
    component: () => import('@/views/admin/TicketsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Ticket Management',
      titleKey: 'nav.ticketManagement',
    },
  },
  {
    path: '/admin/teams',
    name: 'AdminTeams',
    component: () => import('@/views/admin/TeamsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Enterprise Teams',
      titleKey: 'nav.teamManagement',
    },
  },

  // ==================== Payment Admin Routes ====================
  {
    path: '/admin/orders/dashboard',
    name: 'AdminPaymentDashboard',
    component: () => import('@/views/admin/orders/AdminPaymentDashboardView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Payment Dashboard',
      titleKey: 'nav.paymentDashboard',
      requiresPayment: true,
    },
  },
  {
    path: '/admin/orders',
    name: 'AdminOrders',
    component: () => import('@/views/admin/orders/AdminOrdersView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Order Management',
      titleKey: 'nav.orderManagement',
      requiresPayment: true,
    },
  },
  {
    path: '/admin/orders/plans',
    name: 'AdminPaymentPlans',
    component: () => import('@/views/admin/orders/AdminPaymentPlansView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Subscription Plans',
      titleKey: 'nav.paymentPlans',
      requiresPayment: true,
    },
  },

  // ==================== 404 Not Found (unknown /admin/* paths) ====================
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/NotFoundView.vue'),
    meta: {
      title: '404 Not Found',
    },
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    }
    return { top: 0 }
  },
})

let authInitialized = false
const navigationLoading = useNavigationLoadingState()
installPearlNavigationFeedback(router, navigationLoading)
let routePrefetch: ReturnType<typeof useRoutePrefetch> | null = null

router.beforeEach(async (to, _from, next) => {
  // Single-plane boundary: any non-Admin/non-Setup route hands off directly
  // to the React 19 C-side SPA via full-page load.
  if (!isVueOwnedRoutePath(to.path)) {
    handoffToReactPlane(to.fullPath, false)
    next(false)
    return
  }

  const authStore = useAuthStore()
  const appStore = useAppStore()

  if (!authInitialized) {
    authStore.checkAuth()
    authInitialized = true
  }

  const requiresAuth = to.meta.requiresAuth !== false
  const requiresAdmin = to.meta.requiresAdmin === true

  if (to.path === '/setup') {
    try {
      const status = await getSetupStatus()
      if (!status.needs_setup) {
        const dest = resolveCompletedSetupRedirectPath(authStore.isAuthenticated, authStore.isAdmin)
        if (isVueOwnedRoutePath(dest)) {
          next(dest)
        } else {
          handoffToReactPlane(dest, true)
          next(false)
        }
        return
      }
    } catch {
      // Keep setup reachable if status probe fails.
    }
  }

  if (!requiresAuth) {
    next()
    return
  }

  if (!authStore.isAuthenticated) {
    handoffToReactPlane(`/login?redirect=${encodeURIComponent(to.fullPath)}`, true)
    next(false)
    return
  }

  if (requiresAdmin && !authStore.isAdmin) {
    handoffToReactPlane('/dashboard', true)
    next(false)
    return
  }

  if (requiresAdmin && authStore.isAdmin) {
    const adminComplianceStore = useAdminComplianceStore()
    if (!adminComplianceStore.initialized) {
      try {
        await adminComplianceStore.fetchStatus()
      } catch (error) {
        const err = error as { status?: number; code?: string; metadata?: Record<string, string> }
        if (err.status === 423 && err.code === 'ADMIN_COMPLIANCE_ACK_REQUIRED') {
          adminComplianceStore.requireAcknowledgement(err.metadata)
        }
      }
    }
  }

  const defaultHome = '/admin/dashboard'
  const matchedRules = getMatchingRestrictedRouteRules(to.path)
  const needsPublicSettings = Boolean(
    to.meta.requiresPayment ||
      to.meta.requiresRiskControl ||
      to.meta.requiresSubscription ||
      matchedRules.some((rule) => rule.flag),
  )

  if (needsPublicSettings && !appStore.publicSettingsLoaded) {
    try {
      await appStore.fetchPublicSettings()
    } catch (error) {
      console.warn('Failed to load public settings in route guard', error)
    }
  }

  if (authStore.isSimpleMode && isRouteHiddenInSimpleMode(to.path)) {
    next(defaultHome)
    return
  }

  if (appStore.publicSettingsLoaded) {
    for (const rule of matchedRules) {
      if (rule.flag && !isFeatureFlagEnabled(rule.flag)) {
        next(rule.redirectTo ?? defaultHome)
        return
      }
    }
  }

  if (
    to.meta.requiresPayment &&
    appStore.publicSettingsLoaded &&
    appStore.cachedPublicSettings?.payment_enabled === false
  ) {
    next(defaultHome)
    return
  }

  if (
    to.meta.requiresRiskControl &&
    appStore.publicSettingsLoaded &&
    appStore.cachedPublicSettings?.risk_control_enabled === false
  ) {
    next('/admin/settings')
    return
  }

  if (
    to.meta.requiresSubscription &&
    appStore.publicSettingsLoaded &&
    appStore.cachedPublicSettings?.subscription_enabled === false
  ) {
    next(defaultHome)
    return
  }

  if (matchesRoutePrefix(to.path, '/admin/ops') && authStore.isAdmin) {
    const adminSettingsStore = useAdminSettingsStore()
    if (!adminSettingsStore.loaded) {
      await adminSettingsStore.fetch().catch(() => undefined)
    }
    if (!adminSettingsStore.opsMonitoringEnabled) {
      next(defaultHome)
      return
    }
  }

  next()
})

router.beforeResolve(() => {
  return Promise.all([initI18n('full'), import('@/style.css')]).then(() => undefined)
})

router.afterEach((to, _from, failure) => {
  if (failure) return
  if (!routePrefetch) {
    routePrefetch = useRoutePrefetch(router)
    installLinkIntentPrefetch(router)
  }
  routePrefetch.triggerPrefetch(to)
})

const CHUNK_RELOAD_KEY = 'chunk_reload_attempted'

function showChunkRecoveryBanner() {
  if (typeof document === 'undefined' || document.getElementById('pearl-chunk-recovery-banner')) return
  const bar = document.createElement('div')
  bar.id = 'pearl-chunk-recovery-banner'
  bar.setAttribute('role', 'alert')
  bar.style.cssText =
    'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:100000400;display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:12px;border:1px solid var(--border,#4b4233);background:var(--surface,#24211b);color:var(--text,#f3ecdd);font:13px/1.4 system-ui,-apple-system,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);backdrop-filter:blur(10px);max-width:calc(100vw - 24px)'
  const text = document.createElement('span')
  text.textContent = '站点已发布新版本，请刷新页面以加载最新界面。'
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = '立即刷新'
  btn.style.cssText =
    'padding:6px 12px;border:0;border-radius:8px;background:var(--accent,#d6b879);color:var(--canvas,#151412);font-weight:600;cursor:pointer;white-space:nowrap'
  btn.onclick = () => {
    try {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY)
    } catch {
      /* ignore */
    }
    window.location.reload()
  }
  bar.append(text, btn)
  document.body.appendChild(bar)
}

function recoverFromChunkLoadError(): void {
  const now = Date.now()
  let lastReload: string | null = null
  try {
    lastReload = sessionStorage.getItem(CHUNK_RELOAD_KEY)
  } catch {
    lastReload = null
  }
  if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
    try {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, now.toString())
    } catch {
      // ignore storage failures
    }
    console.warn('Chunk load error detected, reloading page to fetch latest version...')
    window.location.reload()
  } else {
    console.error('Chunk load error persists after reload. Showing recovery banner.')
    showChunkRecoveryBanner()
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    recoverFromChunkLoadError()
  })
}

router.onError((error) => {
  console.error('Router error:', error)

  const isChunkLoadError =
    error.message?.includes('Failed to fetch dynamically imported module') ||
    error.message?.includes('Loading chunk') ||
    error.message?.includes('Loading CSS chunk') ||
    error.message?.includes('Importing a module script failed') ||
    error.name === 'ChunkLoadError'

  if (isChunkLoadError) {
    recoverFromChunkLoadError()
  }
})

export default router
