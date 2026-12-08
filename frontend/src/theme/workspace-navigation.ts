export interface WorkspaceNavItem {
  path: string
  label: string
  icon: unknown
  iconSvg?: string
  audience?: 'admin' | 'user'
  workspace?: string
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
    if (path === '/activities/game' || path === '/activities/haolema' || path === '/affiliate' || path.startsWith('/affiliate/')) return 'activities'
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

  // 用户侧栏收敛布局（按实际高频使用偏好排布）：
  // 1) 核心高频一级直达（不折叠）：仪表盘、使用记录、API 密钥、创作台/批量生图、充值/订阅、在线充值(备用/外链)、兑换、薅乐马中心、工单中心、分站工作台/申请开通分站；
  // 2) 次高频业务域按需折叠（>=2 项折叠）：模型与渠道、订阅与订单（我的订阅/我的订单）、邀请返利；
  // 3) 底部组织与扩展外链（>=3 项时折叠，否则单行平铺）。
  const overview = [...(groups.find(group => group.id === 'overview')?.items || [])]
    .sort((a, b) => Number(b.path === '/dashboard') - Number(a.path === '/dashboard'))
  const accessAll = groups.find(group => group.id === 'access')?.items || []
  const creation = groups.find(group => group.id === 'creation')?.items || []
  const purchaseRaw = groups.find(group => group.id === 'purchase')?.items || []
  const activitiesRaw = groups.find(group => group.id === 'activities')?.items || []
  const accountRaw = groups.find(group => group.id === 'account')?.items || []
  const appsRaw = groups.find(group => group.id === 'applications')?.items || []

  push('overview', overview)
  push('keys', accessAll.filter(item => item.path === '/keys'))
  push('creation', creation)

  const tickets = accountRaw.filter(item => item.path === '/tickets')
  push('tickets', tickets)

  const purchaseDirect = [...purchaseRaw].sort((a, b) => {
    const isExternalA = /^https?:\/\//i.test(a.path)
    const isExternalB = /^https?:\/\//i.test(b.path)
    const isBackupA = isExternalA || (a.path.startsWith('/custom/') && /充值|\b(recharge|top[ -]?up)\b/i.test(a.label))
    const isBackupB = isExternalB || (b.path.startsWith('/custom/') && /充值|\b(recharge|top[ -]?up)\b/i.test(b.label))
    const rank = (entry: WorkspaceNavItem, isBackup: boolean) => {
      if (entry.path === '/purchase') return 0
      if (isBackup) return 1
      if (entry.path === '/redeem') return 2
      return 10
    }
    return rank(a, isBackupA) - rank(b, isBackupB)
  })
  push('purchase', purchaseDirect)

  const haolemaDirect = activitiesRaw.filter(
    item => item.path === '/activities/game' || item.path === '/activities/haolema',
  )
  push('activities-direct', haolemaDirect)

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
  const modelChannels = accessAll.filter(item => item.path !== '/keys')
  if (modelChannels.length >= 2) {
    push('models-menu', modelChannels, isZh ? '模型与渠道' : 'Models & Channels')
  } else {
    push('access', modelChannels)
  }

  const billingPaths = new Set(['/subscriptions', '/orders'])
  const subscriptionsAndOrders = accountRaw.filter(
    item => billingPaths.has(item.path) || item.workspace === 'billing',
  )
  if (subscriptionsAndOrders.length >= 2) {
    push('billing-menu', subscriptionsAndOrders, isZh ? '订阅与订单' : 'Subscriptions & Orders')
  } else {
    push('subscriptions-orders', subscriptionsAndOrders)
  }

  const affiliateItems = activitiesRaw.filter(
    item => item.path !== '/activities/game' && item.path !== '/activities/haolema',
  )
  if (affiliateItems.length >= 2) {
    push('activities-menu', affiliateItems, isZh ? '邀请返利' : 'Affiliate')
  } else {
    push('activities', affiliateItems)
  }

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
