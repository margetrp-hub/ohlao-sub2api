<template>
  <PearlNavigation :items="studioItems" :admin="isAdmin" :home-path="homePath" @navigate="handleMenuItemClick" @open-command="emit('openCommand')" />
</template>

<script setup lang="ts">
import { computed, h, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LayoutDashboard as DashboardIcon, KeyRound as KeyIcon, Image as BatchImageIcon,
  ChartNoAxesColumn as ChartIcon, Gift as GiftIcon, UserRound as UserIcon, Users as UsersIcon,
  Folder as FolderIcon, Layers as ChannelIcon, CreditCard as CreditCardIcon,
  WalletCards as RechargeSubscriptionIcon, Globe as GlobeIcon, Server as ServerIcon,
  Bell as BellIcon, Ticket as TicketIcon, Settings as CogIcon, Receipt as OrderIcon,
  ListOrdered as OrderListIcon, Radio as SignalIcon, ShieldCheck as ShieldIcon,
  Tag as PriceTagIcon, Blocks as PluginIcon, Sparkles as StudioIcon, Gamepad2 as GameIcon, CalendarCheck as CalendarCheckIcon } from '@lucide/vue'
import { useAdminSettingsStore, useAppStore, useAuthStore, useOnboardingStore } from '@/stores'
import Icon from '@/components/icons/Icon.vue'
import { FeatureFlags, isFeatureFlagEnabled, isRouteHiddenInSimpleMode, makeSidebarFlag } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'
import { useSubsiteWorkspaceAccess } from '@/composables/useSubsiteWorkspaceAccess'
import PearlNavigation from '@/ui/pearl/components/PearlNavigation.vue'
import { customWorkspace } from '@/theme/workspace-navigation'
import { sanitizeUrl } from '@/utils/url'

interface NavItem {
  path: string
  label: string
  icon: unknown
  iconSvg?: string
  audience?: 'admin' | 'user'
  workspace?: string
  externalUrl?: string
  hideInSimpleMode?: boolean
  children?: NavItem[]
  /**
   * When true, the parent item only toggles the expand/collapse state and
   * does NOT navigate to its `path`. The `path` is purely a stable key.
   */
  expandOnly?: boolean
  /**
   * 可选的功能开关 getter。返回 false 时菜单项被隐藏；返回 undefined/true 时显示。
   * 宽容策略（undefined → 显示）避免 public settings 未加载完成时菜单闪烁消失。
   * Getter 里访问的 reactive 来源（store / composable）会被 computed 自动追踪，
   * 开关切换时菜单自动更新。
   */
  featureFlag?: () => boolean | undefined
}

// applyFeatureFlags 递归过滤掉 featureFlag() === false 的节点（含子节点）。
// 使用 `!== false` 宽容语义：undefined（设置未加载）或 true 都视为显示。
function applyFeatureFlags(items: NavItem[]): NavItem[] {
  const out: NavItem[] = []
  for (const item of items) {
    if (item.featureFlag && item.featureFlag() === false) continue
    if (item.children) {
      out.push({ ...item, children: applyFeatureFlags(item.children) })
    } else {
      out.push(item)
    }
  }
  return out
}

const emit = defineEmits<{ openCommand: [] }>()
const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const onboardingStore = useOnboardingStore()
const adminSettingsStore = useAdminSettingsStore()
const { canUseBatchImage } = useBatchImageAccess()
const { canUseSubsiteWorkspace, hasSubsiteTeamConflict } = useSubsiteWorkspaceAccess()
const isAdmin = computed(() => authStore.isAdmin)
const homePath = computed(() => isAdmin.value ? '/admin/dashboard' : '/dashboard')
const MCPIcon = { render: () => h(Icon, { name: 'mcp' }) }

// Public-settings flags go through the registry in utils/featureFlags.ts,
// which handles the opt-in vs opt-out fallback when settings haven't loaded
// yet. Admin-only flags (not in public settings) stay inline below.
const flagChannelMonitor = makeSidebarFlag(FeatureFlags.channelMonitor)
const flagPayment = makeSidebarFlag(FeatureFlags.payment)
const flagAvailableChannels = makeSidebarFlag(FeatureFlags.availableChannels)
const flagSubscription = makeSidebarFlag(FeatureFlags.subscription)
const flagMCP = makeSidebarFlag(FeatureFlags.mcp)

// 购买入口文案随站点计费模式切换：仅充值 → 「充值」，仅订阅 → 「订阅」，否则「充值/订阅」。
const purchaseNavLabel = computed(() => {
  switch (resolveSiteBillingMode(appStore.cachedPublicSettings)) {
    case 'recharge_only':
      return t('nav.recharge')
    case 'subscription_only':
      return t('nav.subscribe')
    default:
      return t('nav.buySubscription')
  }
})
const flagAffiliate = makeSidebarFlag(FeatureFlags.affiliate)
const flagRiskControl = makeSidebarFlag(FeatureFlags.riskControl)
const flagPluginManagement = makeSidebarFlag(FeatureFlags.pluginManagement)
const flagOpsMonitoring = () => adminSettingsStore.opsMonitoringEnabled
const flagAdminPayment = () => adminSettingsStore.paymentEnabled
const flagBatchImageAccess = () => canUseBatchImage.value
const flagSubsite = makeSidebarFlag(FeatureFlags.subsite)
const flagSubsiteWorkspace = () => flagSubsite() && !appStore.isSubsite && canUseSubsiteWorkspace.value
const flagSubsiteSelfApply = () =>
  flagSubsite() &&
  !appStore.isSubsite &&
  appStore.subsiteSelfApplyEnabled &&
  !canUseSubsiteWorkspace.value &&
  !hasSubsiteTeamConflict.value
const flagTicket = makeSidebarFlag(FeatureFlags.ticket)
const flagTeamFlag = makeSidebarFlag(FeatureFlags.team)
const flagTeam = () => flagTeamFlag() && !appStore.isSubsite && !canUseSubsiteWorkspace.value
const flagStudio = makeSidebarFlag(FeatureFlags.studio)
const flagGame = makeSidebarFlag(FeatureFlags.game)
const flagPointsActivity = () => !appStore.isSubsite || flagGame()

// 简易模式不显示管理员的个人区，两种布局仍使用相同的渠道入口和开关。
function channelNavItems(): NavItem[] {
  return [
    { path: '/available-channels', label: t('nav.availableChannels'), icon: ChannelIcon, featureFlag: flagAvailableChannels },
    { path: '/monitor', label: t('nav.channelStatus'), icon: SignalIcon, featureFlag: flagChannelMonitor },
  ]
}

// buildSelfNavItems 构造用户自己的导航项（用户端主菜单和管理员的"我的账户"子菜单共享这组声明）。
// withDashboard=true 时包含仪表盘（用户端），false 时不含（管理员的个人区已经有独立仪表盘入口）。
//
// 条目顺序：密钥 → 用量 → 可用渠道 → 渠道状态 → 订阅/支付 → 兑换/资料。
// 可用渠道紧挨渠道状态之上，让用户"先看自己能用什么、再看对应状态"。
function buildSelfNavItems(withDashboard: boolean): NavItem[] {
  const items: NavItem[] = []
  if (withDashboard) {
    items.push({ path: '/dashboard', label: t('workspaceNavigation.myOverview'), icon: DashboardIcon })
  }
  items.push(
    { path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon },
    { path: '/batch-image', label: t('nav.batchImage'), icon: BatchImageIcon, hideInSimpleMode: true, featureFlag: flagBatchImageAccess },
    { path: '/studio', label: t('nav.creativeStudio'), icon: StudioIcon, hideInSimpleMode: true, featureFlag: flagStudio },
    { path: '/usage', label: t('nav.usage'), icon: ChartIcon, hideInSimpleMode: true },
    ...channelNavItems(),
    { path: '/subscriptions', label: t('nav.mySubscriptions'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription },
    { path: '/purchase', label: purchaseNavLabel.value, icon: RechargeSubscriptionIcon, hideInSimpleMode: true, featureFlag: flagPayment },
    ...((): NavItem[] => {
      const settings = appStore.cachedPublicSettings
      if (!appStore.isSubsite || !settings?.purchase_subscription_enabled) return []
      const safeExternal = sanitizeUrl(settings.purchase_subscription_url || '')
      if (!safeExternal) return []
      return [{ path: safeExternal, label: purchaseNavLabel.value, icon: RechargeSubscriptionIcon, hideInSimpleMode: true, workspace: 'purchase' }]
    })(),
    { path: '/orders', label: t('nav.myOrders'), icon: OrderListIcon, hideInSimpleMode: true, featureFlag: flagPayment },
    { path: '/redeem', label: t('nav.redeem'), icon: GiftIcon, hideInSimpleMode: true },
    { path: '/activities', label: t('nav.activityCenter'), icon: GiftIcon, hideInSimpleMode: true, featureFlag: flagPointsActivity },
    { path: '/affiliate', label: t('nav.affiliate'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: flagAffiliate },
    { path: '/affiliate/rebates', label: t('nav.cashbackHistory'), icon: OrderIcon, hideInSimpleMode: true, featureFlag: flagAffiliate },
    { path: '/activities/checkin', label: t('nav.dailyCheckin'), icon: CalendarCheckIcon, hideInSimpleMode: true, featureFlag: flagPointsActivity },
    { path: '/activities/game', label: t('nav.haolema'), icon: GameIcon, hideInSimpleMode: true, featureFlag: flagGame },
    { path: '/subsite-admin/overview', label: t('nav.subsiteOverview'), icon: GlobeIcon, hideInSimpleMode: true, featureFlag: flagSubsiteWorkspace },
    { path: '/subsite-admin/site', label: t('nav.subsiteSite'), icon: CogIcon, hideInSimpleMode: true, featureFlag: flagSubsiteWorkspace },
    { path: '/subsite-admin/channels', label: t('nav.subsiteChannels'), icon: ChannelIcon, hideInSimpleMode: true, featureFlag: flagSubsiteWorkspace },
    { path: '/subsite-admin/users', label: t('nav.subsiteUsers'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: flagSubsiteWorkspace },
    { path: '/subsite-admin/finance', label: t('nav.subsiteFinance'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubsiteWorkspace },
    { path: '/subsite-admin/support', label: t('nav.subsiteSupport'), icon: TicketIcon, hideInSimpleMode: true, featureFlag: flagSubsiteWorkspace },
    { path: '/subsite-apply', label: t('nav.subsiteApply'), icon: ServerIcon, hideInSimpleMode: true, featureFlag: flagSubsiteSelfApply },
    { path: '/tickets', label: t('nav.tickets'), icon: TicketIcon, hideInSimpleMode: true, featureFlag: flagTicket },
    { path: '/team', label: t('nav.team'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: flagTeam },
    { path: '/profile', label: t('nav.profile'), icon: UserIcon },
    { path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon, featureFlag: flagMCP },
    ...customMenuItemsForUser.value.map((item): NavItem => ({
      path: `/custom/${item.id}`,
      label: item.label,
      icon: null,
      iconSvg: item.icon_svg,
      audience: 'user',
      workspace: customWorkspace(item, false),
      externalUrl: sanitizeUrl(item.url || '') || undefined,
    })),
  )
  return items
}

// finalizeNav 合并三重过滤：featureFlag 过滤 + simple 模式过滤（与 router/index.ts 共享能力矩阵）。
function finalizeNav(items: NavItem[]): NavItem[] {
  const visible = applyFeatureFlags(items)
  return authStore.isSimpleMode
    ? visible.filter(item => !item.hideInSimpleMode && !isRouteHiddenInSimpleMode(item.path))
    : visible
}

// User navigation items (for regular users)
const userNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(true)))

// Personal navigation items (for admin's "My Account" section, without Dashboard).
// In simple mode the channel links move into the single admin menu.
const personalNavItems = computed((): NavItem[] => finalizeNav(buildSelfNavItems(false)))

// Reuse the permission-filtered navigation; the studio only changes its placement.
const studioItems = computed(() => {
  const extensions = isFeatureFlagEnabled(FeatureFlags.modelPlaza) && !authStore.isSimpleMode
    ? [{ path: '/model-plaza', label: t('nav.modelPlaza'), icon: DashboardIcon }] : []
  if (!isAdmin.value) return appStore.backendModeEnabled ? [] : [...userNavItems.value, ...extensions]
  return [
    ...adminNavItems.value.flatMap(item => item.children?.length ? item.children : [item]),
    ...(!authStore.isSimpleMode ? [{ path: '/dashboard', label: t('workspaceNavigation.myOverview'), icon: DashboardIcon }, ...personalNavItems.value] : []),
    ...extensions
  ]
})

// Custom menu items filtered by visibility
const customMenuItemsForUser = computed(() => {
  const items = appStore.cachedPublicSettings?.custom_menu_items ?? []
  return items
    .filter((item) => item.visibility === 'user')
    .sort((a, b) => a.sort_order - b.sort_order)
})

const customMenuItemsForAdmin = computed(() => {
  return adminSettingsStore.customMenuItems
    .filter((item) => item.visibility === 'admin')
    .sort((a, b) => a.sort_order - b.sort_order)
})

// Admin navigation items
const adminNavItems = computed((): NavItem[] => {
  const monitor: NavItem = {
    path: '/admin/channels/monitor', label: t('nav.channelMonitor'), icon: SignalIcon, featureFlag: flagChannelMonitor
  }
  const baseItems: NavItem[] = [
    { path: '/admin/dashboard', label: t('nav.dashboard'), icon: DashboardIcon },
    { path: '/admin/ops', label: t('nav.ops'), icon: ChartIcon, featureFlag: flagOpsMonitoring },
    { path: '/admin/users', label: t('nav.users'), icon: UsersIcon, hideInSimpleMode: true },
    { path: '/admin/groups', label: t('nav.groups'), icon: FolderIcon },
    {
      path: '/admin/channels',
      label: t('nav.channelManagement'),
      icon: ChannelIcon,
      hideInSimpleMode: true,
      expandOnly: true,
      children: [
        { path: '/admin/channels/pricing', label: t('nav.channelPricing'), icon: PriceTagIcon },
        monitor,
      ],
    },
    // 「仅充值」站点连管理端的「订阅管理」入口也一并收起（路由本身不拦截）。
    { path: '/admin/subscriptions', label: t('nav.subscriptions'), icon: CreditCardIcon, hideInSimpleMode: true, featureFlag: flagSubscription },
    { path: '/admin/accounts', label: t('nav.accounts'), icon: GlobeIcon },
    { path: '/admin/account-health', label: t('nav.accountHealth'), icon: ShieldIcon },
    { path: '/admin/plugins', label: t('nav.plugins'), icon: PluginIcon, featureFlag: flagPluginManagement },
    { path: '/admin/announcements', label: t('nav.announcements'), icon: BellIcon },
    { path: '/admin/proxies', label: t('nav.proxies'), icon: ServerIcon },
    {
      path: '/admin/security-audit',
      label: t('nav.securityAudit'),
      icon: ShieldIcon,
      expandOnly: true,
      featureFlag: flagRiskControl,
      children: [
        { path: '/admin/risk-control', label: t('nav.contentModeration'), icon: ShieldIcon },
        { path: '/admin/prompt-audit', label: t('nav.promptAudit'), icon: ShieldIcon },
      ],
    },
    { path: '/admin/redeem', label: t('nav.redeemCodes'), icon: TicketIcon, hideInSimpleMode: true },
    { path: '/admin/promo-codes', label: t('nav.promoCodes'), icon: GiftIcon, hideInSimpleMode: true },
    {
      path: '/admin/affiliates',
      label: t('nav.affiliateManagement'),
      icon: UsersIcon,
      hideInSimpleMode: true,
      expandOnly: true,
      featureFlag: flagAffiliate,
      children: [
        { path: '/admin/affiliates/invites', label: t('nav.affiliateInviteRecords'), icon: UsersIcon },
        { path: '/admin/affiliates/rebates', label: t('nav.affiliateRebateRecords'), icon: OrderIcon },
        { path: '/admin/affiliates/transfers', label: t('nav.affiliateTransferRecords'), icon: CreditCardIcon },
      ],
    },
    { path: '/admin/subsites', label: t('nav.subsites'), icon: GlobeIcon, hideInSimpleMode: true, featureFlag: flagSubsite },
    { path: '/admin/tickets', label: t('nav.ticketManagement'), icon: TicketIcon, hideInSimpleMode: true, featureFlag: flagTicket },
    { path: '/admin/teams', label: t('nav.teamManagement'), icon: UsersIcon, hideInSimpleMode: true, featureFlag: flagTeam },
    {
      path: '/admin/orders',
      label: t('nav.orderManagement'),
      icon: OrderIcon,
      hideInSimpleMode: true,
      expandOnly: true,
      featureFlag: flagAdminPayment,
      children: [
        { path: '/admin/orders/dashboard', label: t('nav.paymentDashboard'), icon: ChartIcon },
        { path: '/admin/orders', label: t('nav.orderManagement'), icon: OrderIcon },
        { path: '/admin/orders/plans', label: t('nav.paymentPlans'), icon: CreditCardIcon },
      ],
    },
    { path: '/admin/usage', label: t('nav.usage'), icon: ChartIcon },
    { path: '/admin/audit-logs', label: t('nav.auditLogs'), icon: ShieldIcon, hideInSimpleMode: true }
  ]

  const visible = applyFeatureFlags(baseItems)

  // 简易模式保留监控配置，不展开渠道定价、订阅等完整管理菜单。
  if (authStore.isSimpleMode) {
    const filtered = visible.filter(item => !item.hideInSimpleMode && !isRouteHiddenInSimpleMode(item.path))
    filtered.push({ path: '/keys', label: t('nav.apiKeys'), icon: KeyIcon })
    filtered.push(...finalizeNav(channelNavItems()))
    if (flagMCP()) filtered.push({ path: '/settings/mcp', label: t('mcp.title'), icon: MCPIcon })
    filtered.push({ path: '/admin/settings', label: t('nav.settings'), icon: CogIcon })
    for (const cm of customMenuItemsForAdmin.value) {
      filtered.push({ path: `/custom/${cm.id}`, label: cm.label, icon: null, iconSvg: cm.icon_svg, audience: 'admin', workspace: customWorkspace(cm, true) })
    }
    return filtered
  }

  visible.push({ path: '/admin/settings', label: t('nav.settings'), icon: CogIcon })
  for (const cm of customMenuItemsForAdmin.value) {
    visible.push({ path: `/custom/${cm.id}`, label: cm.label, icon: null, iconSvg: cm.icon_svg, audience: 'admin', workspace: customWorkspace(cm, true) })
  }
  return visible
})

function handleMenuItemClick(itemPath: string) {
  appStore.setMobileOpen(false)
  const selector = ({
    '/admin/groups': '#sidebar-group-manage',
    '/admin/accounts': '#sidebar-channel-manage',
    '/keys': '[data-tour="sidebar-my-keys"]'
  } as Record<string, string>)[itemPath]
  if (selector && onboardingStore.isCurrentStep(selector)) onboardingStore.nextStep(500)
}

watch(isAdmin, admin => { if (admin) void adminSettingsStore.fetch() }, { immediate: true })
</script>
