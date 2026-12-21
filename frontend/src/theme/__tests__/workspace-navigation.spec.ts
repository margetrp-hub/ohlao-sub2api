import { describe, expect, it } from 'vitest'
import { activeWorkspaceItem, customWorkspace, filterWorkspaceGroups, groupWorkspaceItems, isEmbeddedGameMenu, pearlNavigationGroups, resolveBackupRechargeLinks, workspaceForPath, workspaceRouteKey, type WorkspaceNavItem } from '../workspace-navigation'

const item = (path: string, label = path): WorkspaceNavItem => ({ path, label, icon: null })
describe('workspace destinations', () => {
  it('embeds first-party game menus without taking over unrelated activity pages', () => {
    expect(isEmbeddedGameMenu({ label: '活动游戏', url: 'https://game.example/game/' })).toBe(true)
    expect(isEmbeddedGameMenu({ label: '办公室', url: '/activities/game' })).toBe(true)
    expect(isEmbeddedGameMenu({ label: '游戏', url: '/game/' })).toBe(true)
    expect(isEmbeddedGameMenu({ label: '抽奖活动', url: 'https://other.example/game/' })).toBe(false)
  })
  it('retains each management destination once and separates personal routes', () => {
    const routes = ['/admin/dashboard', '/admin/users', '/admin/account-health', '/admin/channels/pricing', '/admin/channels/monitor', '/admin/orders/dashboard', '/admin/orders', '/admin/orders/plans', '/admin/affiliates/transfers', '/admin/affiliates/invites', '/admin/affiliates/rebates', '/admin/plugins', '/admin/settings']
    const grouped = groupWorkspaceItems([...routes.map(path => item(path)), item('/admin/orders'), item('/dashboard'), item('/custom/shop')], true)
    expect(grouped.flatMap(group => group.items.map(entry => entry.path)).sort()).toEqual([...routes].sort())
    expect(grouped.map(group => group.id)).toEqual(['overview', 'resources', 'billing', 'operations', 'system'])
    expect(workspaceForPath('/admin/account-health', true)).toBe('resources')
  })
  it('never invents destinations from another role or a disabled feature', () => {
    const groups = groupWorkspaceItems([item('/keys'), item('/profile')], false)
    expect(groups.map(group => group.id)).toEqual(['access', 'account'])
    expect(groups.flatMap(group => group.items)).toHaveLength(2)
    expect(workspaceForPath('/custom/a', true)).toBe('applications')
    expect(groupWorkspaceItems([item('/admin/settings'), item('/keys')], false).flatMap(group => group.items)).toEqual([item('/keys')])
  })
  it('merges user billing into account while purchase retains redemption and admin billing remains separate', () => {
    const userItems = [item('/subscriptions'), item('/orders'), item('/purchase'), item('/redeem'), item('/profile'),
      { ...item('/custom/receipts'), workspace: 'billing' }]
    const userGroups = groupWorkspaceItems(userItems, false)
    expect(userGroups.map(group => group.id)).toEqual(['purchase', 'account'])
    expect(userGroups.find(group => group.id === 'purchase')?.items.map(entry => entry.path)).toEqual(['/purchase', '/redeem'])
    expect(userGroups.find(group => group.id === 'account')?.items.map(entry => entry.path)).toEqual(['/profile', '/subscriptions', '/orders', '/custom/receipts'])
    const adminItems = [item('/admin/orders'), item('/admin/subscriptions'), { ...item('/custom/admin-receipts'), workspace: 'billing', audience: 'admin' as const }]
    expect(groupWorkspaceItems(adminItems, true)).toEqual([{ id: 'billing', items: adminItems }])
    expect(workspaceForPath('/orders', false)).toBe('account')
    expect(workspaceForPath('/subscriptions', false)).toBe('account')
    expect(workspaceForPath('/profile', false)).toBe('account')
    expect(workspaceForPath('/subsite-admin', false)).toBe('account')
    expect(workspaceForPath('/subsite-admin/overview', false)).toBe('account')
    expect(workspaceForPath('/subsite-admin/channels', false)).toBe('account')
    expect(workspaceForPath('/subsite-apply', false)).toBe('account')
    expect(workspaceForPath('/tickets', false)).toBe('account')
    expect(workspaceForPath('/team', false)).toBe('account')
    expect(workspaceForPath('/admin/subsites', true)).toBe('operations')
    expect(workspaceForPath('/admin/tickets', true)).toBe('operations')
    expect(workspaceForPath('/admin/teams', true)).toBe('operations')
  })
  it('classifies custom destinations by their business purpose, even with opaque IDs', () => {
    expect(customWorkspace({ url: '/game/', label: '活动游戏' }, false)).toBe('activities')
    expect(customWorkspace({ url: 'https://example.invalid/shop/', label: '商城' }, false)).toBe('purchase')
    expect(customWorkspace({ url: '/shop/', label: '商城管理' }, true)).toBe('billing')
    const groups = groupWorkspaceItems([
      { ...item('/custom/opaque-a', '商城'), workspace: 'purchase', audience: 'user' },
      { ...item('/custom/opaque-b', '游戏'), workspace: 'activities', audience: 'user' },
      { ...item('/custom/admin-secret'), workspace: 'billing', audience: 'admin' },
      item('/batch-image'), item('/model-plaza')
    ], false)
    expect(groups.map(group => group.id)).toEqual(['access', 'creation', 'purchase', 'activities'])
    expect(groups.flatMap(group => group.items)).toHaveLength(4)
  })
  it('uses the same workspace for native and custom purchase pages while separating games and admin roles', () => {
    const menu = [
      { id: 'opaque-shop', url: '/shop/', label: '商城', visibility: 'user' },
      { id: 'opaque-game', url: '/game/', label: '游戏', visibility: 'user' },
      { id: 'admin-shop', url: '/shop/admin/', label: '商城管理', visibility: 'admin' },
      { id: 'admin-game', url: '/game/admin/', label: '游戏管理', visibility: 'admin' },
    ]
    expect(workspaceRouteKey('/custom/opaque-shop', menu)).toBe(workspaceRouteKey('/purchase', menu))
    expect(workspaceRouteKey('/custom/opaque-shop', menu)).toBe('user:purchase')
    expect(workspaceRouteKey('/custom/opaque-game', menu)).toBe('user:activities')
    expect(workspaceRouteKey('/custom/opaque-game', menu)).not.toBe(workspaceRouteKey('/custom/opaque-shop', menu))
    expect(workspaceRouteKey('/custom/admin-shop', menu)).toBe(workspaceRouteKey('/admin/orders', menu))
    expect(workspaceRouteKey('/custom/admin-shop', menu)).toBe('admin:billing')
    expect(workspaceRouteKey('/custom/admin-game', menu)).toBe('admin:operations')
    expect(workspaceRouteKey('/custom/admin-shop', [])).toBe('user:applications')
    expect(workspaceRouteKey('/orders', menu)).toBe(workspaceRouteKey('/profile', menu))
  })
  it('selects the exact child and handles monitor redirect queries', () => {
    const items = ['/admin/orders', '/admin/orders/plans', '/monitor', '/monitor/cards'].map(path => item(path))
    expect(activeWorkspaceItem(items, '/admin/orders/plans/12')?.path).toBe('/admin/orders/plans')
    expect(activeWorkspaceItem(items, '/admin/orders-extra')).toBeUndefined()
    expect(activeWorkspaceItem(items, '/monitor', 'cards')?.path).toBe('/monitor')
    expect(activeWorkspaceItem(items, '/monitor/cards')?.path).toBe('/monitor')
    expect(activeWorkspaceItem(items, '/monitor', 'status')?.path).toBe('/monitor')
  })
  it('keeps a single channel-status destination after merging the old cards entry', () => {
    const groups = groupWorkspaceItems([item('/monitor'), item('/monitor/cards')], false)
    expect(groups.flatMap(group => group.items.map(entry => entry.path))).toEqual(['/monitor'])
  })
  it('searches permitted labels and routes with all query terms', () => {
    const groups = groupWorkspaceItems([item('/keys', 'API Keys'), item('/subscriptions', '订阅套餐')], false)
    expect(filterWorkspaceGroups(groups, ' api keys ').flatMap(group => group.items)).toEqual([item('/keys', 'API Keys')])
    expect(filterWorkspaceGroups(groups, '订阅')).toHaveLength(1)
    expect(filterWorkspaceGroups(groups, 'unavailable')).toEqual([])
  })
})

describe('Pearl sidebar composition', () => {
  it('merges check-in points and cashback into Activity Center while keeping Game Center as a top-level sidebar item', () => {
    const entries = [item('/affiliate', '邀请返现'), item('/affiliate/rebates', '返现记录'), item('/activities/game', '游戏中心'), item('/activities/checkin', '签到积分')]
    const groups = pearlNavigationGroups(entries, false)
    expect(groups).toEqual([
      {
        id: 'activities-menu',
        label: '活动中心',
        items: [item('/activities/checkin', '签到积分'), item('/affiliate', '邀请返现'), item('/affiliate/rebates', '返现记录')],
      },
      {
        id: 'game-center',
        items: [item('/activities/game', '游戏中心')],
      },
    ])
    expect(activeWorkspaceItem(entries, '/affiliate/rebates')?.path).toBe('/affiliate/rebates')

    // When unified /activities entry is present, collapse check-in/affiliate under Activity Center and keep Game Center standalone.
    const unifiedEntries = [item('/activities', '活动中心'), ...entries]
    const unifiedGroups = pearlNavigationGroups(unifiedEntries, false)
    expect(unifiedGroups).toEqual([
      {
        id: 'activities',
        items: [item('/activities', '活动中心')],
      },
      {
        id: 'game-center',
        items: [item('/activities/game', '游戏中心')],
      },
    ])
    const collapsedItems = unifiedGroups.flatMap(g => g.items)
    expect(activeWorkspaceItem(collapsedItems, '/activities/game')?.path).toBe('/activities/game')
    expect(activeWorkspaceItem(collapsedItems, '/activities/haolema')?.path).toBe('/activities/game')
    expect(activeWorkspaceItem(collapsedItems, '/affiliate')?.path).toBe('/activities')
    expect(activeWorkspaceItem(collapsedItems, '/affiliate/rebates')?.path).toBe('/activities')
  })
  it('keeps invitation, rebate and withdrawal records in one permission-filtered group', () => {
    const paths = ['/admin/affiliates/transfers', '/admin/orders', '/admin/affiliates/rebates', '/admin/affiliates/invites', '/admin/settings']
    const groups = pearlNavigationGroups(paths.map(path => item(path)), true)
    expect(groups.find(group => group.label === '邀请返现')?.items.map(entry => entry.path)).toEqual(['/admin/affiliates/invites', '/admin/affiliates/rebates', '/admin/affiliates/transfers'])
    expect(groups.flatMap(group => group.items.map(entry => entry.path)).sort()).toEqual([...paths].sort())
    expect(pearlNavigationGroups([item('/admin/affiliates/rebates')], true)).toEqual([{ id: 'affiliate-menu', label: '邀请返现', items: [item('/admin/affiliates/rebates')] }])
    expect(pearlNavigationGroups([item('/admin/settings')], true).some(group => group.id === 'affiliate-menu')).toBe(false)
  })

  it('nests audit, payments and channels without duplicating or losing a permitted destination', () => {
    const paths = ['/admin/dashboard', '/admin/users', '/admin/accounts', '/admin/channels/pricing', '/admin/channels/monitor', '/admin/redeem', '/admin/promo-codes', '/admin/orders/dashboard', '/admin/orders', '/admin/orders/plans', '/admin/subscriptions', '/admin/risk-control', '/admin/prompt-audit', '/admin/audit-logs', '/admin/settings']
    const groups = pearlNavigationGroups(paths.map(path => item(path)), true)
    expect(groups.filter(group => group.label).map(group => [group.label, group.items.map(entry => entry.path)])).toEqual([
      ['渠道管理', ['/admin/channels/pricing', '/admin/channels/monitor']],
      ['支付管理', ['/admin/orders/dashboard', '/admin/orders', '/admin/orders/plans', '/admin/redeem', '/admin/promo-codes']],
      ['审计管理', ['/admin/risk-control', '/admin/prompt-audit', '/admin/audit-logs']]
    ])
    expect(groups.flatMap(group => group.items.map(entry => entry.path)).sort()).toEqual([...paths].sort())
    expect(pearlNavigationGroups([item('/admin/settings')], true)).toEqual([{ id: 'system', items: [item('/admin/settings')] }])
  })

  it('orders user sidebar as purchase, dashboard, keys, usage, model hub, then creation', () => {
    const video = { ...item('/custom/existing-video-id', '视频'), workspace: customWorkspace({ url: 'https://example.invalid/video/', label: '视频' }, false) }
    const groups = pearlNavigationGroups([item('/monitor'), video, item('/keys'), item('/usage'), item('/dashboard'), item('/purchase', '充值/兑换'), item('/batch-image'), item('/model-plaza')], false)
    expect(groups.flatMap(group => group.items.map(entry => entry.path))).toEqual(['/purchase', '/dashboard', '/keys', '/usage', '/monitor', '/model-plaza', '/custom/existing-video-id', '/batch-image'])
    expect(groups.find(group => group.id === 'models-menu')?.label).toBe('模型中心')
    expect(groups.find(group => group.id === 'creation')?.items).toContain(video)
  })

  it('merges recharge, backup recharge and redeem into first purchase entry while grouping Activity Center and Model Hub', () => {
    const backup = { ...item('/custom/opaque-payment-id', '在线充值（备用）'), workspace: customWorkspace({ url: 'https://configured.example.invalid/payment/start', label: '在线充值（备用）' }, false), externalUrl: 'https://configured.example.invalid/payment/start', audience: 'user' as const }
    const purchase = item('/purchase', '充值/兑换')
    const shop = { ...item('/custom/shop', '商城'), workspace: 'purchase' }
    const entries = [backup, purchase, item('/redeem'), item('/dashboard', '个人总览'), item('/keys', 'API 密钥'), item('/usage', '使用记录'), item('/subscriptions'), item('/orders'), item('/tickets'), item('/activities/haolema', '薅乐马中心'), item('/affiliate', '邀请返利'), item('/affiliate/rebates', '返现记录'), item('/subsite-admin', '分站工作台'), item('/subsite-apply', '申请开通分站'), item('/model-plaza'), item('/available-channels'), item('/monitor'), shop, backup]
    const groups = pearlNavigationGroups(entries, false)
    expect(groups.slice(0, 5).map(group => group.id)).toEqual(['purchase', 'overview', 'keys', 'usage', 'models-menu'])
    expect(groups.find(group => group.id === 'purchase')?.label).toBeUndefined()
    expect(groups.find(group => group.id === 'purchase')?.items.map(entry => entry.path)).toEqual([
      '/purchase',
      '/custom/shop',
    ])
    expect(groups.find(group => group.id === 'models-menu')?.label).toBe('模型中心')
    expect(groups.find(group => group.id === 'models-menu')?.items.map(entry => entry.path)).toEqual(['/model-plaza', '/available-channels', '/monitor'])
    expect(groups.find(group => group.id === 'activities-menu')?.label).toBe('活动中心')
    expect(groups.find(group => group.id === 'activities-menu')?.items.map(entry => entry.path)).toEqual(['/affiliate', '/affiliate/rebates'])
    expect(groups.find(group => group.id === 'game-center')?.items.map(entry => entry.path)).toEqual(['/activities/haolema'])
    expect(groups.find(group => group.label === '订阅与订单')?.items.map(entry => entry.path)).toEqual(['/subscriptions', '/orders'])
    expect(groups.find(group => group.id === 'tickets')?.items.map(entry => entry.path)).toEqual(['/tickets'])
    expect(groups.find(group => group.id === 'subsites')?.items.map(entry => entry.path)).toEqual(['/subsite-admin', '/subsite-apply'])
    expect(pearlNavigationGroups([backup], false).flatMap(group => group.items)).toEqual([backup])
    expect(pearlNavigationGroups([backup], true)).toEqual([])
    expect(resolveBackupRechargeLinks({
      custom_menu_items: [
        { id: '1', label: '在线充值（备用）', url: 'https://catfk.com/shop/ohlao', visibility: 'user', sort_order: 0 },
        { id: '2', label: '智商检测', url: 'https://manxue.ai/', visibility: 'user', sort_order: 1 },
      ],
    })).toEqual([{ id: 'custom-1', label: '在线充值（备用）', url: 'https://catfk.com/shop/ohlao' }])
  })

  it('groups split subsite workspace pages into collapsible subsite-menu while keeping account items separate', () => {
    const subsitePaths = [
      '/subsite-admin/overview',
      '/subsite-admin/site',
      '/subsite-admin/channels',
      '/subsite-admin/users',
      '/subsite-admin/finance',
      '/subsite-admin/support',
    ]
    const groups = pearlNavigationGroups([item('/profile'), ...subsitePaths.map(p => item(p)), item('/tickets')], false)
    const subsiteGroup = groups.find(g => g.id === 'subsite-menu')
    expect(subsiteGroup?.label).toBe('分站工作台')
    expect(subsiteGroup?.items.map(i => i.path)).toEqual(subsitePaths)
    expect(groups.find(g => g.id === 'tickets')?.items.map(i => i.path)).toEqual(['/tickets'])
    expect(groups.find(g => g.id === 'account')?.items.map(i => i.path)).toEqual(['/profile'])
    expect(activeWorkspaceItem(subsitePaths.map(p => item(p)), '/subsite-admin/channels')?.path).toBe('/subsite-admin/channels')
  })
})
