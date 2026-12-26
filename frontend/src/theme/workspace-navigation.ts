import type { SidebarIconMotion } from '@ai-design-system/ui/primitives'
import type { UiIconName } from '@ai-design-system/ui/kinetic'
import { sanitizeUrl } from '@/utils/url'

export interface WorkspaceNavItem {
  path: string
  label: string
  icon: unknown
  iconSvg?: string
  uiIcon?: UiIconName
  iconMotion?: SidebarIconMotion
  audience?: 'admin' | 'user'
  workspace?: string
  externalUrl?: string
}

const NAV_UI_ICON_BY_PATH: Record<string, UiIconName> = {
  '/purchase': 'wallet',
  '/dashboard': 'grid',
  '/admin/dashboard': 'grid',
  '/model-plaza': 'grid',
  '/keys': 'key',
  '/usage': 'chart',
  '/admin/usage': 'chart',
  '/admin/ops': 'chart',
  '/admin/orders/dashboard': 'chart',
  '/available-channels': 'layers',
  '/subsite-admin/channels': 'layers',
  '/admin/channels': 'layers',
  '/monitor': 'activity',
  '/admin/channels/monitor': 'activity',
  '/studio': 'sparkles',
  '/batch-image': 'image',
  '/subscriptions': 'credit-card',
  '/admin/subscriptions': 'credit-card',
  '/subsite-admin/finance': 'credit-card',
  '/admin/orders/plans': 'credit-card',
  '/admin/affiliates/transfers': 'credit-card',
  '/orders': 'receipt',
  '/affiliate/rebates': 'receipt',
  '/admin/orders': 'receipt',
  '/admin/affiliates/rebates': 'receipt',
  '/admin/redeem': 'receipt',
  '/admin/channels/pricing': 'bookmark',
  '/activities/checkin': 'calendar',
  '/team': 'users',
  '/affiliate': 'users',
  '/admin/users': 'users',
  '/subsite-admin/users': 'users',
  '/admin/teams': 'users',
  '/admin/affiliates': 'users',
  '/admin/affiliates/invites': 'users',
  '/profile': 'user',
  '/tickets': 'message',
  '/subsite-admin/support': 'message',
  '/admin/tickets': 'message',
  '/admin/settings': 'settings',
  '/subsite-admin/site': 'settings',
  '/admin/account-health': 'shield',
  '/admin/security-audit': 'shield',
  '/admin/risk-control': 'shield',
  '/admin/prompt-audit': 'shield',
  '/admin/audit-logs': 'shield',
  '/admin/proxies': 'server',
  '/subsite-apply': 'server',
  '/admin/groups': 'folder',
  '/admin/announcements': 'bell',
}

const NAV_ICON_MOTION_BY_PATH: Record<string, SidebarIconMotion> = {
  '/activities': 'wiggle',
  '/redeem': 'wiggle',
  '/admin/promo-codes': 'wiggle',
  '/activities/game': 'wiggle',
  '/activities/haolema': 'wiggle',
  '/admin/plugins': 'bounce',
  '/admin/accounts': 'rise',
  '/admin/subsites': 'rise',
  '/subsite-admin/overview': 'rise',
  '/settings/mcp': 'twinkle',
}

export function resolveNavUiIcon(item: Pick<WorkspaceNavItem, 'path' | 'uiIcon' | 'iconSvg' | 'workspace'>): UiIconName | null {
  if (item.iconSvg) return null
  if (item.uiIcon) return item.uiIcon
  if (NAV_UI_ICON_BY_PATH[item.path]) return NAV_UI_ICON_BY_PATH[item.path]
  if (item.workspace === 'purchase' && /^https?:\/\//i.test(item.path)) return 'wallet'
  return null
}

export function resolveNavIconMotion(item: Pick<WorkspaceNavItem, 'path' | 'iconMotion' | 'iconSvg'>): SidebarIconMotion {
  if (item.iconMotion) return item.iconMotion
  if (NAV_ICON_MOTION_BY_PATH[item.path]) return NAV_ICON_MOTION_BY_PATH[item.path]
  if (item.iconSvg || item.path.startsWith('/custom/')) return 'bounce'
  return 'rise'
}

export interface BackupRechargeLink {
  id: string
  label: string
  url: string
}

export interface WorkspaceGroup {
  id: string
  items: WorkspaceNavItem[]
}

export interface PearlNavigationGroup extends WorkspaceGroup {
  /** A label creates an expandable navigation group; unnamed groups stay flat. */
  label?: string
}

const ADMIN_GROUPS = ['overview', 'resources', 'billing', 'operations', 'system', 'applications']
const USER_GROUPS = ['overview', 'access', 'creation', 'purchase', 'activities', 'account', 'applications']

export function isBackupRechargeCustomItem(item: { url?: string; label: string }): boolean {
  const safeUrl = sanitizeUrl(item.url || '')
  if (!safeUrl || !/^https?:\/\//i.test(safeUrl)) return false
  if (customWorkspace(item, false) !== 'purchase') return false
  return /充值|备用|支付|套餐|\b(recharge|top[ -]?up|payment|checkout|billing|purchase)\b/i.test(item.label)
}

export function isBackupRechargeNavItem(item: Pick<WorkspaceNavItem, 'path' | 'label' | 'workspace' | 'externalUrl'>): boolean {
  if (/^https?:\/\//i.test(item.path)) return true
  if (item.externalUrl && isBackupRechargeCustomItem({ url: item.externalUrl, label: item.label })) return true
  return item.path.startsWith('/custom/') && /充值|备用|\b(recharge|top[ -]?up)\b/i.test(item.label)
}

export function resolveBackupRechargeLinks(
  settings: {
    custom_menu_items?: Array<{ id: string; label: string; url?: string; visibility?: string; sort_order?: number }>
    purchase_subscription_enabled?: boolean
    purchase_subscription_url?: string
  } | null | undefined,
  isSubsite = false,
  fallbackLabel = '在线充值（备用）',
): BackupRechargeLink[] {
  const out: BackupRechargeLink[] = []
  const seenUrls = new Set<string>()
  const customItems = [...(settings?.custom_menu_items ?? [])]
    .filter(item => item.visibility === 'user')
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  for (const item of customItems) {
    if (!isBackupRechargeCustomItem(item)) continue
    const safeUrl = sanitizeUrl(item.url || '')
    if (!safeUrl || seenUrls.has(safeUrl)) continue
    seenUrls.add(safeUrl)
    out.push({ id: `custom-${item.id}`, label: item.label, url: safeUrl })
  }
  if (isSubsite && settings?.purchase_subscription_enabled) {
    const safeExternal = sanitizeUrl(settings.purchase_subscription_url || '')
    if (safeExternal && /^https?:\/\//i.test(safeExternal) && !seenUrls.has(safeExternal)) {
      seenUrls.add(safeExternal)
      out.push({ id: 'subsite-backup-purchase', label: fallbackLabel, url: safeExternal })
    }
  }
  return out
}

export function isEmbeddedGameMenu(item: { label: string; url?: string }): boolean {
  if (/活动游戏|activity\s*game/i.test(item.label)) return true
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://workspace.invalid'
    const url = new URL(item.url || '', base)
    return url.pathname === '/activities/game' || (url.origin === base && /^\/game\/?$/.test(url.pathname))
  } catch { return false }
}

export function workspaceAudience(item: WorkspaceNavItem): 'admin' | 'user' {
  return item.path.startsWith('/admin/') ? 'admin' : item.audience || 'user'
}

export function customWorkspace(item: { url?: string; label: string }, admin: boolean): string {
  let pathname = ''
  try { pathname = new URL(item.url || '', 'https://workspace.invalid').pathname.toLowerCase() } catch { /* Unknown destinations remain available. */ }
  if (/^\/(game|games|lottery)(\/|$)/.test(pathname) || /游戏|抽奖|\b(game|lottery)\b/i.test(item.label)) return admin ? 'operations' : 'activities'
  if (/^\/(shop|store|purchase)(\/|$)/.test(pathname) || /商城|商店|\b(shop|store)\b/i.test(item.label)) return admin ? 'billing' : 'purchase'
  if (/^\/(recharge|top-up|topup|payment|checkout)(\/|$)/.test(pathname) || /充值|\b(recharge|top[ -]?up)\b/i.test(item.label)) return admin ? 'billing' : 'purchase'
  if (/^\/(studio|batch-image|video|videos)(\/|$)/.test(pathname) || /图像|绘图|生图|视频|\b(studio|video)\b/i.test(item.label)) return admin ? 'applications' : 'creation'
  return 'applications'
}

export function workspaceRouteKey(path: string, menu: { id: string; url?: string; label: string; visibility: string }[] = []): string {
  const custom = path.startsWith('/custom/') ? menu.find(item => `/custom/${item.id}` === path) : undefined
  const admin = path.startsWith('/admin/') || custom?.visibility === 'admin'
  return `${admin ? 'admin' : 'user'}:${custom ? customWorkspace(custom, admin) : workspaceForPath(path, admin)}`
}

export function workspaceForPath(path: string, admin: boolean): string {
  if (!admin) {
    if (path === '/model-plaza') return 'access'
    if (path === '/batch-image' || path === '/studio') return 'creation'
    if (['/dashboard', '/usage'].includes(path)) return 'overview'
    if (path.startsWith('/keys/') || ['/keys', '/available-channels', '/monitor', '/monitor/cards'].includes(path)) return 'access'
    if (['/purchase', '/redeem'].includes(path)) return 'purchase'
    if (['/subscriptions', '/orders', '/subsite-apply', '/tickets', '/team'].includes(path) || path === '/subsite-admin' || path.startsWith('/subsite-admin/')) return 'account'
    if (path === '/activities' || path === '/activities/checkin' || path === '/activities/game' || path === '/activities/haolema' || path === '/affiliate' || path.startsWith('/affiliate/')) return 'activities'
    return path === '/profile' ? 'account' : 'applications'
  }
  if (['/admin/dashboard', '/admin/ops', '/admin/usage'].includes(path)) return 'overview'
  if (['/admin/users', '/admin/groups', '/admin/accounts', '/admin/account-health'].includes(path) || path.startsWith('/admin/channels/')) return 'resources'
  if (['/admin/subscriptions', '/admin/redeem', '/admin/promo-codes', '/admin/affiliates/transfers'].includes(path) || path.startsWith('/admin/orders')) return 'billing'
  if (['/admin/announcements', '/admin/subsites', '/admin/tickets', '/admin/teams'].includes(path) || path.startsWith('/admin/affiliates/')) return 'operations'
  if (['/admin/plugins', '/admin/proxies', '/admin/risk-control', '/admin/prompt-audit', '/admin/audit-logs', '/admin/settings'].includes(path)) return 'system'
  return 'applications'
}

export function groupWorkspaceItems(items: WorkspaceNavItem[], admin: boolean): WorkspaceGroup[] {
  const seen = new Set<string>()
  const groups = new Map<string, WorkspaceNavItem[]>()
  for (const item of items) {
    if (workspaceAudience(item) !== (admin ? 'admin' : 'user')) continue
    if (item.path === '/monitor/cards') continue
    if (seen.has(item.path)) continue
    seen.add(item.path)
    const order = admin ? ADMIN_GROUPS : USER_GROUPS
    const workspace = !admin && item.workspace === 'billing' ? 'account' : item.workspace
    const group = workspace && order.includes(workspace) ? workspace : workspaceForPath(item.path, admin)
    groups.set(group, [...(groups.get(group) || []), item])
  }
  return (admin ? ADMIN_GROUPS : USER_GROUPS)
    .filter(id => groups.has(id))
    .map(id => ({ id, items: !admin && id === 'account'
      ? groups.get(id)!.sort((a, b) => Number(b.path === '/profile') - Number(a.path === '/profile'))
      : groups.get(id)! }))
}

export function activeWorkspaceItem(items: WorkspaceNavItem[], path: string, _view?: unknown): WorkspaceNavItem | undefined {
  if (path === '/redeem' && !items.some(item => item.path === '/redeem')) {
    const purchase = items.find(item => item.path === '/purchase')
    if (purchase) return purchase
  }
  if (path === '/activities/haolema' && !items.some(item => item.path === path)) {
    const gameCenter = items.find(item => item.path === '/activities/game')
    if (gameCenter) return gameCenter
  }
  const activityPaths = ['/activities/checkin', '/affiliate', '/affiliate/rebates']
  if (activityPaths.includes(path) && !items.some(item => item.path === path)) {
    const activityCenter = items.find(item => item.path === '/activities')
    if (activityCenter) return activityCenter
  }
  return items.filter(item => {
    if (item.path === '/monitor/cards') return false
    if (item.path === '/monitor') return path === '/monitor' || path === '/monitor/cards'
    return path === item.path || path.startsWith(item.path + '/')
  }).sort((a, b) => b.path.length - a.path.length)[0]
}

/** Compose the Pearl sidebar from already permission-filtered routes without inventing destinations. */
export function pearlNavigationGroups(items: WorkspaceNavItem[], admin: boolean, isZh = true): PearlNavigationGroup[] {
  const groups = groupWorkspaceItems(items, admin)
  const result: PearlNavigationGroup[] = []
  const push = (id: string, entries: WorkspaceNavItem[], label?: string) => {
    if (entries.length) result.push({ id, items: entries, ...(label ? { label } : {}) })
  }
  if (admin) {
    const affiliatePaths = ['/admin/affiliates/invites', '/admin/affiliates/rebates', '/admin/affiliates/transfers']
    const allItems = groups.flatMap(group => group.items)
    const affiliates = affiliatePaths.flatMap(path => allItems.filter(item => item.path === path))
    const affiliateAnchor = groups.some(group => group.id === 'billing') ? 'billing' : 'operations'
    for (const group of groups) {
      const entries = group.items.filter(item => !affiliatePaths.includes(item.path))
      const match = group.id === 'resources'
        ? (item: WorkspaceNavItem) => item.path.startsWith('/admin/channels/')
        : group.id === 'billing'
          ? (item: WorkspaceNavItem) =>
            item.path === '/admin/orders' ||
            item.path.startsWith('/admin/orders/') ||
            item.path === '/admin/redeem' ||
            item.path === '/admin/promo-codes'
          : group.id === 'system'
            ? (item: WorkspaceNavItem) => ['/admin/risk-control', '/admin/prompt-audit', '/admin/audit-logs'].includes(item.path)
            : null
      if (!match) {
        push(group.id, entries)
      } else {
        const billingOrder = ['/admin/orders/dashboard', '/admin/orders', '/admin/orders/plans', '/admin/redeem', '/admin/promo-codes']
        const nestedRaw = entries.filter(match)
        const nested = group.id === 'billing'
          ? [...nestedRaw].sort((a, b) => {
            const ia = billingOrder.indexOf(a.path)
            const ib = billingOrder.indexOf(b.path)
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
          })
          : nestedRaw
        const flat = entries.filter(item => !match(item))
        if (group.id === 'resources') push(group.id, flat)
        push(`${group.id}-menu`, nested, group.id === 'resources' ? '渠道管理' : group.id === 'billing' ? '支付管理' : '审计管理')
        if (group.id !== 'resources') push(group.id, flat)
      }
      if (group.id === affiliateAnchor) push('affiliate-menu', affiliates, '邀请返现')
    }
    return result
  }

  // 用户侧栏收敛布局（按实际高频使用顺序排布）：
  // 1) 充值/兑换（合并原 充值/订阅 + 在线充值(备用) + 兑换，点击进入 4 按钮统一切换页）；
  // 2) 个人总览（/dashboard）；
  // 3) API 密钥（/keys）；
  // 4) 使用记录（/usage）；
  // 5) 模型中心（原 模型与渠道，折叠收纳 模型广场/可用渠道/渠道状态）；
  // 6) 创作台/生图、活动中心（合并 薅乐马中心 + 邀请返利 + 返现记录）、订阅与订单、工单、分站、组织与工具。
  const overviewAll = groups.find(group => group.id === 'overview')?.items || []
  const dashboardItems = overviewAll.filter(item => item.path === '/dashboard')
  const usageItems = overviewAll.filter(item => item.path === '/usage')
  const otherOverviewItems = overviewAll.filter(item => item.path !== '/dashboard' && item.path !== '/usage')
  const accessAll = groups.find(group => group.id === 'access')?.items || []
  const creation = groups.find(group => group.id === 'creation')?.items || []
  const purchaseRaw = groups.find(group => group.id === 'purchase')?.items || []
  const activitiesRaw = groups.find(group => group.id === 'activities')?.items || []
  const accountRaw = groups.find(group => group.id === 'account')?.items || []
  const appsRaw = groups.find(group => group.id === 'applications')?.items || []

  const hasUnifiedPurchase = purchaseRaw.some(item => item.path === '/purchase')
  const purchaseDirect = [...purchaseRaw]
    .filter(item => {
      if (!hasUnifiedPurchase) return true
      if (item.path === '/redeem') return false
      if (isBackupRechargeNavItem(item)) return false
      return true
    })
    .sort((a, b) => {
      const rank = (entry: WorkspaceNavItem) => {
        if (entry.path === '/purchase') return 0
        if (isBackupRechargeNavItem(entry)) return 1
        if (entry.path === '/redeem') return 2
        return 10
      }
      return rank(a) - rank(b)
    })
  // 1. 充值/兑换
  push('purchase', purchaseDirect)
  // 2. 个人总览
  push('overview', [...dashboardItems, ...otherOverviewItems])
  // 3. API 密钥
  push('keys', accessAll.filter(item => item.path === '/keys'))
  // 4. 使用记录
  push('usage', usageItems)
  // 5. 模型中心（原 模型与渠道）
  const modelChannels = accessAll.filter(item => item.path !== '/keys')
  if (modelChannels.length >= 2) {
    push('models-menu', modelChannels, isZh ? '模型中心' : 'Model Hub')
  } else {
    push('access', modelChannels)
  }

  push('creation', creation)

  // 活动中心（/activities 内部 3 Tab：签到积分 / 邀请返利 / 返现记录）+ 独立顶层侧栏入口「游戏中心」（/activities/game）
  const isGameCenterPath = (path: string) => path === '/activities/game' || path === '/activities/haolema'
  const gameCenterItems = activitiesRaw.filter(item => isGameCenterPath(item.path))
  const nonGameActivities = activitiesRaw.filter(item => !isGameCenterPath(item.path))
  const hasUnifiedActivities = nonGameActivities.some(item => item.path === '/activities')
  const activitySubPaths = new Set(['/activities/checkin', '/affiliate', '/affiliate/rebates'])
  const activityRank = (item: WorkspaceNavItem) => {
    if (item.path === '/activities') return -1
    if (item.path === '/activities/checkin') return 0
    if (item.path === '/affiliate') return 2
    if (item.path === '/affiliate/rebates') return 3
    return 10
  }
  const activitiesFiltered = hasUnifiedActivities
    ? nonGameActivities.filter(item => !activitySubPaths.has(item.path))
    : nonGameActivities
  const activitiesOrdered = [...activitiesFiltered].sort((a, b) => activityRank(a) - activityRank(b))
  if (activitiesOrdered.length >= 2) {
    push('activities-menu', activitiesOrdered, isZh ? '活动中心' : 'Activity Center')
  } else {
    push('activities', activitiesOrdered)
  }
  push('game-center', gameCenterItems)

  const billingPaths = new Set(['/subscriptions', '/orders'])
  const subscriptionsAndOrders = accountRaw.filter(
    item => billingPaths.has(item.path) || item.workspace === 'billing',
  )
  if (subscriptionsAndOrders.length >= 2) {
    push('billing-menu', subscriptionsAndOrders, isZh ? '订阅与订单' : 'Subscriptions & Orders')
  } else {
    push('subscriptions-orders', subscriptionsAndOrders)
  }

  const tickets = accountRaw.filter(item => item.path === '/tickets')
  push('tickets', tickets)

  const isSubsiteWorkspacePath = (path: string) =>
    path === '/subsite-admin' || path.startsWith('/subsite-admin/')
  const subsiteWorkspaceItems = accountRaw.filter(item => isSubsiteWorkspacePath(item.path))
  const subsiteApplyItems = accountRaw.filter(item => item.path === '/subsite-apply')
  if (subsiteWorkspaceItems.length >= 2) {
    push('subsite-menu', subsiteWorkspaceItems, isZh ? '分站工作台' : 'Subsite Console')
    push('subsites', subsiteApplyItems)
  } else {
    push('subsites', [...subsiteWorkspaceItems, ...subsiteApplyItems])
  }

  const subsitePaths = new Set(['/subsite-apply'])
  const remainingAccount = accountRaw.filter(
    item =>
      item.path !== '/tickets' &&
      !isSubsiteWorkspacePath(item.path) &&
      !subsitePaths.has(item.path) &&
      !billingPaths.has(item.path) &&
      item.workspace !== 'billing',
  )
  const toolsMerged = [...remainingAccount, ...appsRaw]
  if (toolsMerged.length >= 3) {
    push('workspace-tools-menu', toolsMerged, isZh ? '组织与工具' : 'Workspace & Tools')
  } else {
    push('account', remainingAccount)
    push('applications', appsRaw)
  }

  return result
}

export function filterWorkspaceGroups(groups: WorkspaceGroup[], query: string): WorkspaceGroup[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return groups.map(group => ({ ...group, items: group.items.filter(item => {
    const text = `${item.label} ${item.path}`.toLocaleLowerCase()
    return words.every(word => text.includes(word))
  }) })).filter(group => group.items.length > 0)
}
