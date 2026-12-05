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
    if (['/subscriptions', '/orders', '/subsite-admin', '/subsite-apply', '/tickets', '/team'].includes(path)) return 'account'
    if (path === '/activities/game' || path === '/activities/haolema' || path === '/affiliate' || path.startsWith('/affiliate/')) return 'activities'
    return path === '/profile' ? 'account' : 'applications'
  }
  if (['/admin/dashboard', '/admin/ops', '/admin/usage'].includes(path)) return 'overview'
  if (['/admin/users', '/admin/groups', '/admin/accounts', '/admin/account-health'].includes(path) || path.startsWith('/admin/channels/')) return 'resources'
  if (path === '/admin/subscriptions' || path.startsWith('/admin/orders') || path === '/admin/affiliates/transfers') return 'billing'
  if (['/admin/announcements', '/admin/redeem', '/admin/promo-codes', '/admin/subsites', '/admin/tickets', '/admin/teams'].includes(path) || path.startsWith('/admin/affiliates/')) return 'operations'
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
export function pearlNavigationGroups(items: WorkspaceNavItem[], admin: boolean): PearlNavigationGroup[] {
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
          ? (item: WorkspaceNavItem) => item.path === '/admin/orders' || item.path.startsWith('/admin/orders/')
          : group.id === 'system'
            ? (item: WorkspaceNavItem) => ['/admin/risk-control', '/admin/prompt-audit', '/admin/audit-logs'].includes(item.path)
            : null
      if (!match) {
        push(group.id, entries)
      } else {
        const nested = entries.filter(match)
        const flat = entries.filter(item => !match(item))
        if (group.id === 'resources') push(group.id, flat)
        push(`${group.id}-menu`, nested, group.id === 'resources' ? '渠道管理' : group.id === 'billing' ? '支付管理' : '审计管理')
        if (group.id !== 'resources') push(group.id, flat)
      }
      if (group.id === affiliateAnchor) push('affiliate-menu', affiliates, '邀请返现')
    }
    return result
  }
  const access = groups.find(group => group.id === 'access')?.items || []
  push('overview', [...(groups.find(group => group.id === 'overview')?.items || [])].sort((a, b) => Number(b.path === '/dashboard') - Number(a.path === '/dashboard')))
  push('keys', access.filter(item => item.path === '/keys'))
  push('creation', groups.find(group => group.id === 'creation')?.items || [])
  push('access', access.filter(item => item.path !== '/keys'))
  for (const group of groups.filter(group => !['overview', 'access', 'creation'].includes(group.id))) {
    if (group.id === 'activities') {
      const affiliate = group.items.filter(item => item.path === '/affiliate' || item.path.startsWith('/affiliate/'))
      push('affiliate-menu', affiliate, affiliate.find(item => item.path === '/affiliate')?.label)
      push(group.id, group.items.filter(item => !affiliate.includes(item)))
      continue
    }
    if (group.id !== 'purchase') { push(group.id, group.items); continue }
    const purchase = group.items.find(item => item.path === '/purchase')
    const backup = group.items.filter(item => item.path.startsWith('/custom/') && /充值|\b(recharge|top[ -]?up)\b/i.test(item.label))
    if (!purchase || !backup.length) { push(group.id, group.items); continue }
    const nested = [purchase, ...backup]
    const nestedPaths = new Set(nested.map(item => item.path))
    push('purchase-menu', nested, purchase.label)
    push(group.id, group.items.filter(item => !nestedPaths.has(item.path)))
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
