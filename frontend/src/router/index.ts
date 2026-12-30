/**
 * Vue Router configuration for Sub2API frontend
 * Defines all application routes with lazy loading and navigation guards
 */

import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useAdminComplianceStore } from '@/stores/adminCompliance'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useNavigationLoadingState } from '@/composables/useNavigationLoading'
import { useRoutePrefetch, installLinkIntentPrefetch } from '@/composables/useRoutePrefetch'
import { checkBatchImageAccess } from '@/composables/useBatchImageAccess'
import { checkSubsiteWorkspaceAccess, loadSubsiteApplicationStatus } from '@/composables/useSubsiteWorkspaceAccess'
import { getSetupStatus } from '@/api/setup'
import { resolveCompletedSetupRedirectPath } from './setupRedirect'
import { installPearlNavigationFeedback } from '@/ui/pearl/motion/pageMotion'
import { initI18n } from '@/i18n'
import {
  FeatureFlags,
  getMatchingRestrictedRouteRules,
  isChannelMonitorV1Mode,
  isFeatureFlagEnabled,
  isRouteHiddenInSimpleMode,
  matchesRoutePrefix,
} from '@/utils/featureFlags'
import { matchesFrontendReactRoute } from '@/utils/frontendPlane'

/**
 * Route definitions with lazy loading
 */
const routes: RouteRecordRaw[] = [
  // ==================== Setup Routes ====================
  {
    path: '/setup',
    name: 'Setup',
    component: () => import('@/views/setup/SetupWizardView.vue'),
    meta: {
      requiresAuth: false,
      title: 'Setup'
    }
  },

  // ==================== Public Routes ====================
  {
    path: '/',
    alias: '/home',
    name: 'Home',
    component: () => import('@/views/HomeView.vue'),
    meta: {
      requiresAuth: false,
      title: 'Home'
    }
  },
  {
    path: '/docs',
    name: 'PublicDocs',
    component: () => import('@/ui/public/PublicDocs.vue'),
    meta: { requiresAuth: false, title: '开发文档' }
  },
  {
    path: '/docs/:slug',
    name: 'PublicDocsPage',
    component: () => import('@/ui/public/PublicDocs.vue'),
    meta: { requiresAuth: false, title: '开发文档' }
  },
  {
    path: '/image',
    alias: '/image/',
    name: 'PublicImage',
    component: () => import('@/ui/public/PublicImagePage.vue'),
    meta: { requiresAuth: false, title: 'AI 生图' }
  },
  {
    path: '/video',
    alias: '/video/',
    name: 'PublicVideo',
    component: () => import('@/ui/public/PublicVideoPage.vue'),
    meta: { requiresAuth: false, title: 'AI 视频' }
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/auth/LoginView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'Login',
      titleKey: 'auth.signIn'
    }
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/auth/RegisterView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'Register',
      titleKey: 'auth.createAccount'
    }
  },
  {
    path: '/email-verify',
    name: 'EmailVerify',
    component: () => import('@/views/auth/EmailVerifyView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'Verify Email'
    }
  },
  {
    path: '/auth/callback',
    name: 'OAuthCallback',
    alias: '/auth/oauth/callback',
    component: () => import('@/views/auth/OAuthCallbackView.vue'),
    meta: {
      requiresAuth: false,
      title: 'OAuth Callback',
      titleKey: 'auth.oauthCallbackPageTitle'
    }
  },
  {
    path: '/auth/linuxdo/callback',
    name: 'LinuxDoOAuthCallback',
    component: () => import('@/views/auth/LinuxDoCallbackView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'LinuxDo OAuth Callback',
      titleKey: 'auth.linuxdoCallbackPageTitle'
    }
  },
  {
    path: '/auth/wechat/callback',
    name: 'WeChatOAuthCallback',
    component: () => import('@/views/auth/WechatCallbackView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'WeChat OAuth Callback',
      titleKey: 'auth.wechatCallbackPageTitle'
    }
  },
  {
    path: '/auth/wechat/payment/callback',
    name: 'WeChatPaymentOAuthCallback',
    component: () => import('@/views/auth/WechatPaymentCallbackView.vue'),
    meta: {
      requiresAuth: false,
      title: 'WeChat Payment Callback',
      titleKey: 'auth.wechatPaymentCallbackPageTitle'
    }
  },
  {
    path: '/auth/dingtalk/callback',
    name: 'DingTalkOAuthCallback',
    component: () => import('@/views/auth/DingTalkCallbackView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'DingTalk OAuth Callback',
      titleKey: 'auth.dingtalkCallbackPageTitle'
    }
  },
  {
    path: '/auth/dingtalk/email-completion',
    name: 'dingtalk-email-completion',
    component: () => import('@/views/auth/DingTalkEmailCompletionView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'DingTalk Email Completion'
    }
  },
  {
    path: '/auth/oidc/callback',
    name: 'OIDCOAuthCallback',
    component: () => import('@/views/auth/OidcCallbackView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'OIDC OAuth Callback',
      titleKey: 'auth.oidcCallbackPageTitle'
    }
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('@/views/auth/ForgotPasswordView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'Forgot Password',
      titleKey: 'auth.forgotPasswordTitle'
    }
  },
  {
    path: '/reset-password',
    name: 'ResetPassword',
    component: () => import('@/views/auth/ResetPasswordView.vue'),
    meta: {
      authLayout: true,
      requiresAuth: false,
      title: 'Reset Password'
    }
  },
  {
    path: '/key-usage',
    name: 'KeyUsage',
    component: () => import('@/views/KeyUsageView.vue'),
    meta: {
      requiresAuth: false,
      title: 'Key Usage',
    }
  },
  {
    path: '/legal/:documentId',
    name: 'LegalDocument',
    component: () => import('@/views/public/LegalDocumentView.vue'),
    meta: {
      requiresAuth: false,
      title: 'Legal Document'
    }
  },
  {
    path: '/model-plaza',
    // /models belongs to the API gateway; the public browser catalog needs its own URL.
    alias: '/catalog',
    name: 'ModelPlaza',
    component: () => import('@/views/ModelPlazaView.vue'),
    meta: {
      requiresAuth: false,
      title: 'Model Plaza',
      titleKey: 'modelPlaza.title'
    }
  },
  {
    path: '/models',
    redirect: '/catalog'
  },

  // ==================== User Routes ====================
  {
    path: '/dashboard',
    name: 'Dashboard',
    component: () => import('@/views/user/DashboardView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Dashboard',
      titleKey: 'dashboard.title',
      descriptionKey: 'dashboard.welcomeMessage'
    }
  },
  {
    path: '/keys/connect',
    name: 'Connection',
    component: () => import('@/views/user/ConnectionView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Connection guide',
      titleKey: 'connection.title'
    }
  },
  {
    path: '/keys',
    name: 'Keys',
    component: () => import('@/views/user/KeysView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'API Keys',
      titleKey: 'keys.title',
      descriptionKey: 'keys.description'
    }
  },
  {
    path: '/batch-image',
    name: 'BatchImageGuide',
    alias: '/docs/batch-image',
    component: () => import('@/views/user/BatchImageGuideView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Batch Image Guide',
      titleKey: 'batchImageGuide.title',
      descriptionKey: 'batchImageGuide.description'
    }
  },
  {
    path: '/usage',
    name: 'Usage',
    component: () => import('@/views/user/UsageView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Usage Records',
      titleKey: 'usage.title',
      descriptionKey: 'usage.description'
    }
  },
  {
    path: '/redeem',
    name: 'Redeem',
    component: () => import('@/views/user/RedeemView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Redeem Code',
      titleKey: 'redeem.title',
      descriptionKey: 'redeem.description'
    }
  },
  {
    path: '/affiliate',
    name: 'Affiliate',
    component: () => import('@/views/user/AffiliateView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Affiliate',
      titleKey: 'affiliate.title',
      descriptionKey: 'affiliate.description'
    }
  },
  {
    path: '/affiliate/rebates',
    name: 'AffiliateRebates',
    component: () => import('@/views/user/AffiliateRebatesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Cashback History',
      titleKey: 'nav.cashbackHistory'
    }
  },
  {
    path: '/studio',
    name: 'CreativeStudio',
    component: () => import('@/views/user/StudioView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'AI Creative Studio',
      titleKey: 'nav.creativeStudio'
    }
  },
  {
    path: '/activities',
    name: 'ActivityCenter',
    component: () => import('@/views/user/ActivityCenterView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Activity Center',
      titleKey: 'nav.activityCenter'
    }
  },
  {
    path: '/activities/checkin',
    name: 'DailyCheckin',
    component: () => import('@/views/user/DailyCheckinView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Check-In Points',
      titleKey: 'nav.dailyCheckin'
    }
  },
  {
    path: '/activities/game',
    alias: ['/activities/haolema'],
    name: 'Game',
    component: () => import('@/ui/pearl/components/applications/PearlGameView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Game Center',
      titleKey: 'nav.haolema'
    }
  },
  {
    path: '/subsite-admin',
    redirect: '/subsite-admin/overview',
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Subsite Console',
      titleKey: 'nav.subsiteWorkspace'
    }
  },
  {
    path: '/subsite-admin/overview',
    name: 'SubsiteOverview',
    component: () => import('@/views/user/subsite/SubsiteOverviewView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Subsite Overview',
      titleKey: 'nav.subsiteOverview'
    }
  },
  {
    path: '/subsite-admin/site',
    name: 'SubsiteSite',
    component: () => import('@/views/user/subsite/SubsiteSiteView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Brand & Domains',
      titleKey: 'nav.subsiteSite'
    }
  },
  {
    path: '/subsite-admin/channels',
    name: 'SubsiteChannels',
    component: () => import('@/views/user/subsite/SubsiteChannelsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Channels & Self-Operated',
      titleKey: 'nav.subsiteChannels'
    }
  },
  {
    path: '/subsite-admin/users',
    name: 'SubsiteUsers',
    component: () => import('@/views/user/subsite/SubsiteUsersView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Subsite Users',
      titleKey: 'nav.subsiteUsers'
    }
  },
  {
    path: '/subsite-admin/finance',
    name: 'SubsiteFinance',
    component: () => import('@/views/user/subsite/SubsiteFinanceView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Finance & Bonus Codes',
      titleKey: 'nav.subsiteFinance'
    }
  },
  {
    path: '/subsite-admin/support',
    name: 'SubsiteSupport',
    component: () => import('@/views/user/subsite/SubsiteSupportView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Announcements & Tickets',
      titleKey: 'nav.subsiteSupport'
    }
  },
  {
    path: '/subsite-apply',
    name: 'SubsiteApply',
    component: () => import('@/views/user/SubsiteApplyView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Apply for Subsite',
      titleKey: 'nav.subsiteApply'
    }
  },
  {
    path: '/tickets',
    name: 'UserTickets',
    component: () => import('@/views/user/TicketsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Tickets',
      titleKey: 'nav.tickets'
    }
  },
  {
    path: '/ip-whitelist',
    redirect: { path: '/tickets', query: { category: 'ip_whitelist' } }
  },
  {
    path: '/team',
    name: 'UserTeam',
    component: () => import('@/views/user/TeamWorkspaceView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Enterprise Team',
      titleKey: 'nav.team'
    }
  },
  {
    path: '/available-channels',
    name: 'UserAvailableChannels',
    component: () => import('@/views/user/AvailableChannelsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Available Channels',
      titleKey: 'availableChannels.title',
      descriptionKey: 'availableChannels.description'
    }
  },
  {
    path: '/settings/mcp',
    name: 'MCP',
    component: () => import('@/views/user/MCPView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'MCP Connection',
      titleKey: 'mcp.title',
      descriptionKey: 'mcp.description'
    }
  },
  {
    path: '/oauth/mcp/authorize',
    name: 'MCPOAuthAuthorize',
    component: () => import('@/views/auth/MCPOAuthAuthorizeView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Authorize MCP Application',
      titleKey: 'mcp.consentTitle'
    }
  },
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('@/views/user/ProfileView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Profile',
      titleKey: 'profile.title',
      descriptionKey: 'profile.description'
    }
  },
  {
    path: '/subscriptions',
    name: 'Subscriptions',
    component: () => import('@/views/user/SubscriptionsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'My Subscriptions',
      titleKey: 'userSubscriptions.title',
      descriptionKey: 'userSubscriptions.description',
      requiresSubscription: true
    }
  },
  {
    path: '/purchase',
    name: 'PurchaseSubscription',
    component: () => import('@/views/user/PaymentView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Purchase Subscription',
      titleKey: 'nav.buySubscription',
      descriptionKey: 'purchase.description',
      requiresPayment: true
    }
  },
  {
    path: '/orders',
    name: 'OrderList',
    component: () => import('@/views/user/UserOrdersView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'My Orders',
      titleKey: 'nav.myOrders',
      requiresPayment: true
    }
  },
  {
    path: '/payment/qrcode',
    name: 'PaymentQRCode',
    component: () => import('@/views/user/PaymentQRCodeView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Payment',
      titleKey: 'payment.qr.scanToPay',
      requiresPayment: true
    }
  },
  {
    path: '/payment/result',
    name: 'PaymentResult',
    component: () => import('@/views/user/PaymentResultView.vue'),
    meta: {
      requiresAuth: false,
      requiresAdmin: false,
      title: 'Payment Result',
      titleKey: 'payment.result.title',
      requiresPayment: false
    }
  },
  {
    path: '/payment/stripe',
    name: 'StripePayment',
    component: () => import('@/views/user/StripePaymentView.vue'),
    meta: {
      requiresAuth: false,
      requiresAdmin: false,
      title: 'Stripe Payment',
      titleKey: 'payment.stripePay',
      requiresPayment: false
    }
  },
  {
    path: '/payment/airwallex',
    name: 'AirwallexPayment',
    component: () => import('@/views/user/AirwallexPaymentView.vue'),
    meta: {
      requiresAuth: false,
      requiresAdmin: false,
      title: 'Airwallex Payment',
      titleKey: 'payment.airwallexPay',
      requiresPayment: false
    }
  },
  {
    path: '/payment/stripe-popup',
    name: 'StripePopup',
    component: () => import('@/views/user/StripePopupView.vue'),
    meta: {
      requiresAuth: false,
      requiresAdmin: false,
      title: 'Payment',
      requiresPayment: false
    }
  },
  {
    path: '/custom/:id',
    name: 'CustomPage',
    component: () => import('@/ui/pearl/components/applications/PearlApplicationView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: false,
      title: 'Custom Page',
      titleKey: 'customPage.title',
    }
  },

  // ==================== Admin Routes ====================
  {
    path: '/admin',
    redirect: '/admin/dashboard'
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
      descriptionKey: 'admin.dashboard.description'
    }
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
      descriptionKey: 'admin.ops.description'
    }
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
      descriptionKey: 'admin.audit.description'
    }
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
      descriptionKey: 'admin.users.description'
    }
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
      descriptionKey: 'admin.groups.description'
    }
  },
  {
    path: '/admin/channels',
    redirect: '/admin/channels/pricing'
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
      descriptionKey: 'admin.channels.description'
    }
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
      descriptionKey: 'admin.channelMonitor.description'
    }
  },
  // OHLAO_CHANNEL_MONITOR_CARDS_ROUTE
  {
    path: '/monitor/cards',
    redirect: (to) => ({ path: '/monitor', query: { ...to.query, view: 'cards' } })
  },
  {
    path: '/monitor',
    name: 'ChannelStatus',
    component: () => import('@/views/user/ChannelStatusView.vue'),
    meta: {
      requiresAuth: false,
      requiresAdmin: false,
      title: 'Channel Status',
      titleKey: 'nav.channelStatus'
    }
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
      descriptionKey: 'admin.subscriptions.description'
    }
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
      descriptionKey: 'admin.accounts.description'
    }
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
      descriptionKey: 'admin.accountHealth.description'
    }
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
      descriptionKey: 'admin.plugins.description'
    }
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
      descriptionKey: 'admin.announcements.description'
    }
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
      descriptionKey: 'admin.proxies.description'
    }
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
      descriptionKey: 'admin.redeem.description'
    }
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
      descriptionKey: 'admin.promo.description'
    }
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
      descriptionKey: 'admin.settings.description'
    }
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
      requiresRiskControl: true
    }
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
      requiresRiskControl: true
    }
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
      descriptionKey: 'admin.usage.description'
    }
  },
  {
    path: '/admin/affiliates',
    redirect: '/admin/affiliates/invites'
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
      descriptionKey: 'admin.affiliates.invitesDescription'
    }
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
      descriptionKey: 'admin.affiliates.rebatesDescription'
    }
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
      descriptionKey: 'admin.affiliates.transfersDescription'
    }
  },
  {
    path: '/admin/subsites',
    name: 'AdminSubsites',
    component: () => import('@/views/admin/SubsitesView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Subsites',
      titleKey: 'nav.subsites'
    }
  },
  {
    path: '/admin/tickets',
    name: 'AdminTickets',
    component: () => import('@/views/admin/TicketsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Ticket Management',
      titleKey: 'nav.ticketManagement'
    }
  },
  {
    path: '/admin/teams',
    name: 'AdminTeams',
    component: () => import('@/views/admin/TeamsView.vue'),
    meta: {
      requiresAuth: true,
      requiresAdmin: true,
      title: 'Enterprise Teams',
      titleKey: 'nav.teamManagement'
    }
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
      requiresPayment: true
    }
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
      requiresPayment: true
    }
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
      requiresPayment: true
    }
  },

  // ==================== 404 Not Found ====================
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/NotFoundView.vue'),
    meta: {
      title: '404 Not Found'
    }
  }
]

/**
 * Create router instance
 */
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(_to, _from, savedPosition) {
    // Scroll to saved position when using browser back/forward
    if (savedPosition) {
      return savedPosition
    }
    // Scroll to top for new routes
    return { top: 0 }
  }
})

/**
 * Navigation guard: Authentication check
 */
let authInitialized = false

// 初始化导航加载状态和预加载
const navigationLoading = useNavigationLoadingState()
installPearlNavigationFeedback(router, navigationLoading)
// 延迟初始化预加载，传入 router 实例
let routePrefetch: ReturnType<typeof useRoutePrefetch> | null = null
const BACKEND_MODE_ALLOWED_PATHS = [
  '/login',
  '/key-usage',
  '/setup',
  '/payment/result',
  '/payment/airwallex',
  '/payment/stripe',
  '/payment/stripe-popup',
  '/legal',
]
const BACKEND_MODE_CALLBACK_PATHS = [
  '/auth/callback',
  '/auth/oauth/callback',
  '/auth/linuxdo/callback',
  '/auth/dingtalk/callback',
  '/auth/dingtalk/email-completion',
  '/auth/oidc/callback',
  '/auth/wechat/callback',
  '/auth/wechat/payment/callback',
]
const BACKEND_MODE_PENDING_AUTH_PATHS = ['/register', '/email-verify']

export function isBackendModePublicRouteAllowed(path: string, hasPendingAuthSession: boolean): boolean {
  if (BACKEND_MODE_ALLOWED_PATHS.some((allowedPath) => matchesRoutePrefix(path, allowedPath))) {
    return true
  }

  if (BACKEND_MODE_CALLBACK_PATHS.some((callbackPath) => path === callbackPath)) {
    return true
  }

  if (hasPendingAuthSession && BACKEND_MODE_PENDING_AUTH_PATHS.some((allowedPath) => path === allowedPath)) {
    return true
  }

  return false
}

router.beforeEach(async (to, _from, next) => {
  const authStore = useAuthStore()
  const appStore = useAppStore()

  // Restore auth state from localStorage on first navigation (page refresh)
  if (!authInitialized) {
    authStore.checkAuth()
    authInitialized = true
  }

  // Dual-plane cross-boundary handoff: routes enabled on the React 19 C-side
  // plane perform a full-page load so Go FrontendServer serves dist/react/index.html.
  // Admin/subsite-admin/setup are permanently blocked inside matchesFrontendReactRoute.
  // Respect explicit ?__plane=vue override for side-by-side comparison.
  if (
    typeof window !== 'undefined' &&
    String(to.query.__plane || '').toLowerCase() !== 'vue' &&
    appStore.frontendReactRoutes.length > 0 &&
    matchesFrontendReactRoute(to.path, appStore.frontendReactRoutes)
  ) {
    window.location.assign(to.fullPath)
    return
  }

  // Check if route requires authentication
  const requiresAuth = to.meta.requiresAuth !== false // Default to true
  const requiresAdmin = to.meta.requiresAdmin === true

  if (to.path === '/setup') {
    try {
      const status = await getSetupStatus()
      if (!status.needs_setup) {
        next(resolveCompletedSetupRedirectPath(authStore.isAuthenticated, authStore.isAdmin))
        return
      }
    } catch {
      // If setup status cannot be determined, keep the setup page reachable.
    }
  }

  // If route doesn't require auth, allow access
  if (!requiresAuth) {
    // If already authenticated and trying to access login/register, redirect to appropriate dashboard
    if (authStore.isAuthenticated && (to.path === '/login' || to.path === '/register')) {
      // In backend mode, non-admin users should NOT be redirected away from login
      // (they are blocked from all protected routes, so redirecting would cause a loop)
      if (appStore.backendModeEnabled && !authStore.isAdmin) {
        next()
        return
      }
      // Admin users go to admin dashboard, regular users go to user dashboard
      next(authStore.isAdmin ? '/admin/dashboard' : '/dashboard')
      return
    }
    // Model Plaza:公开路由但受「启用开关 + 可选强制登录 + 简易模式」控制(后端同口径 fail-closed)
    if (to.path === '/model-plaza' || to.path === '/catalog') {
      if (!appStore.publicSettingsLoaded) {
        try {
          await appStore.fetchPublicSettings()
        } catch (error) {
          console.warn('Failed to load public settings in route guard', error)
        }
      }
      const plazaSettings = appStore.cachedPublicSettings
      // 仅在设置成功加载且明确为 false 时拦截(瞬时加载失败视为未知,由后端 404 兜底)
      if (appStore.publicSettingsLoaded && plazaSettings?.model_plaza_enabled === false) {
        next(
          authStore.isAuthenticated
            ? authStore.isAdmin
              ? '/admin/dashboard'
              : '/dashboard'
            : '/home'
        )
        return
      }
      if (plazaSettings?.model_plaza_require_auth === true && !authStore.isAuthenticated) {
        next({ path: '/login', query: { redirect: to.fullPath } })
        return
      }
      if (authStore.isAuthenticated && authStore.isSimpleMode) {
        next(authStore.isAdmin ? '/admin/dashboard' : '/dashboard')
        return
      }
      // Backend mode:登录的非管理员也不可见(匿名由下方公共拦截处理,广场不在白名单)
      if (appStore.backendModeEnabled && authStore.isAuthenticated && !authStore.isAdmin) {
        next('/login')
        return
      }
    }
    // Channel Monitor: 对未注册/未登录游客开放只读 V2 公开状态页，但仍受渠道监控开关、V1 模式与后台模式约束
    if (to.path === '/monitor') {
      if (!appStore.publicSettingsLoaded) {
        try {
          await appStore.fetchPublicSettings()
        } catch (error) {
          console.warn('Failed to load public settings in route guard', error)
        }
      }
      if (appStore.publicSettingsLoaded && !isFeatureFlagEnabled(FeatureFlags.channelMonitor)) {
        next(
          authStore.isAuthenticated
            ? authStore.isAdmin
              ? '/admin/dashboard'
              : '/dashboard'
            : '/home'
        )
        return
      }
      if (!authStore.isAuthenticated && isChannelMonitorV1Mode()) {
        next({ path: '/login', query: { redirect: to.fullPath } })
        return
      }
      if (appStore.backendModeEnabled && authStore.isAuthenticated && !authStore.isAdmin) {
        next('/login')
        return
      }
    }
    // Subsite white-label isolation: main-site media showcases are not exposed on subsites.
    if (appStore.isSubsite && (to.name === 'PublicImage' || to.name === 'PublicVideo')) {
      next('/')
      return
    }
    // Backend mode: block public pages for unauthenticated users (except login, key-usage, setup)
    if (appStore.backendModeEnabled && !authStore.isAuthenticated) {
      const isAllowed = isBackendModePublicRouteAllowed(to.path, authStore.hasPendingAuthSession)
      if (!isAllowed) {
        next('/login')
        return
      }
    }
    next()
    return
  }

  // Route requires authentication
  if (!authStore.isAuthenticated) {
    // Not authenticated, redirect to login
    next({
      path: '/login',
      query: { redirect: to.fullPath } // Save intended destination
    })
    return
  }

  // Check admin requirement
  if (requiresAdmin && !authStore.isAdmin) {
    // User is authenticated but not admin, redirect to user dashboard
    next('/dashboard')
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


  const defaultHome = authStore.isAdmin ? '/admin/dashboard' : '/dashboard'
  const matchedRules = getMatchingRestrictedRouteRules(to.path)
  const needsSubsiteActivityCheck =
    appStore.isSubsite && (to.path === '/activities' || matchesRoutePrefix(to.path, '/activities/checkin'))
  const needsPublicSettings = Boolean(
    to.meta.requiresPayment
    || to.meta.requiresRiskControl
    || to.meta.requiresSubscription
    || needsSubsiteActivityCheck
    || matchedRules.some((rule) => rule.flag),
  )

  // 公共设置可能尚未加载（App.vue 的 onMounted 异步拉取晚于首次导航，且纯静态部署
  // 无 __APP_CONFIG__ 注入）。先确保设置加载完成，再按功能开关拦截。
  if (needsPublicSettings && !appStore.publicSettingsLoaded) {
    try {
      await appStore.fetchPublicSettings()
    } catch (error) {
      console.warn('Failed to load public settings in route guard', error)
    }
  }

  // 简易模式下拦截全部受限常规菜单与账务路由（与 AppSidebar 共享规则）
  if (authStore.isSimpleMode && isRouteHiddenInSimpleMode(to.path)) {
    next(defaultHome)
    return
  }

  // Only an explicit value from successfully loaded settings can disable a route.
  // A transient settings failure is unknown state, not a confirmed feature toggle.
  if (appStore.publicSettingsLoaded) {
    if (needsSubsiteActivityCheck && !isFeatureFlagEnabled(FeatureFlags.game)) {
      next(defaultHome)
      return
    }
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
    next(authStore.isAdmin ? '/admin/settings' : '/dashboard')
    return
  }

  // 订阅功能是 opt-out 开关：只有显式 false 才拦截「我的订阅」页直达。
  if (
    to.meta.requiresSubscription &&
    appStore.publicSettingsLoaded &&
    appStore.cachedPublicSettings?.subscription_enabled === false
  ) {
    next(defaultHome)
    return
  }

  // 批量生图权限：仅拥有支持批量生图密钥的用户可访问
  if (matchesRoutePrefix(to.path, '/batch-image') || matchesRoutePrefix(to.path, '/docs/batch-image')) {
    const allowed = await checkBatchImageAccess().catch(() => false)
    if (!allowed) {
      next(defaultHome)
      return
    }
  }

  // 分站站长工作台：仅主站上的分站站长可访问
  if (matchesRoutePrefix(to.path, '/subsite-admin')) {
    if (appStore.isSubsite) {
      next('/dashboard')
      return
    }
    const isOwner = await checkSubsiteWorkspaceAccess().catch(() => false)
    if (!isOwner) {
      next('/dashboard')
      return
    }
  }

  // 分站申请页：分站域名、未开放自助申请、分站站长、分站用户均不可访问（团队冲突保留进入并由页面预检置灰提示）
  if (matchesRoutePrefix(to.path, '/subsite-apply')) {
    if (appStore.isSubsite || (appStore.publicSettingsLoaded && !appStore.subsiteSelfApplyEnabled)) {
      next('/dashboard')
      return
    }
    const statusView = await loadSubsiteApplicationStatus().catch(() => null)
    const isSubsiteOwner = Boolean(statusView?.owned_subsite && statusView.owned_subsite.status !== 'closed')
    const isSubsiteUser = statusView?.ineligible_reason === 'subsite_user'
    if (isSubsiteOwner || isSubsiteUser) {
      next('/dashboard')
      return
    }
  }

  // 管理员 OPS 监控开关拦截
  if (matchesRoutePrefix(to.path, '/admin/ops') && authStore.isAdmin) {
    const adminSettingsStore = useAdminSettingsStore()
    if (!adminSettingsStore.loaded) {
      await adminSettingsStore.fetch().catch(() => undefined)
    }
    if (!adminSettingsStore.opsMonitoringEnabled) {
      next('/admin/dashboard')
      return
    }
  }

  // Backend mode: admin gets full access, non-admin blocked
  if (appStore.backendModeEnabled) {
    if (authStore.isAuthenticated && authStore.isAdmin) {
      next()
      return
    }
    const isAllowed = isBackendModePublicRouteAllowed(to.path, authStore.hasPendingAuthSession)
    if (!isAllowed) {
      next('/login')
      return
    }
  }

  // All checks passed, allow navigation
  next()
})

/**
 * Navigation guard: End loading and trigger prefetch
 */
router.beforeResolve(to => {
  const scope = to.meta.authLayout
    ? 'auth'
    : (to.meta.requiresAdmin || to.path.startsWith('/admin') ? 'full' : 'user')
  return Promise.all([
    initI18n(scope),
    !to.meta.authLayout && import('@/style.css'),
  ]).then(() => undefined)
})

router.afterEach((to, _from, failure) => {
  if (failure) return

  // 懒初始化预加载（首次导航时创建，传入 router 实例）
  if (!routePrefetch) {
    routePrefetch = useRoutePrefetch(router)
    installLinkIntentPrefetch(router)
  }
  // 触发路由预加载（在浏览器空闲时执行）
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
    try { sessionStorage.removeItem(CHUNK_RELOAD_KEY) } catch { /* ignore */ }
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

/**
 * Navigation guard: Error handling
 * Handles dynamic import failures caused by deployment updates
 */
router.onError((error) => {
  console.error('Router error:', error)

  // Check if this is a dynamic import failure (chunk loading error)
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
