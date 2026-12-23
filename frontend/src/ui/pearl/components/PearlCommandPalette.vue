<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Activity, ArrowRight, Bell, BookOpen, Check, Copy, CreditCard, Gauge, Globe, KeyRound, Languages, Layers3,
  MessageSquare, Moon, Palette, Plus, RefreshCw, Search, Server, Settings, ShieldAlert, Sparkles, Sun, Users, Wallet, X
} from '@lucide/vue'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { findZeroResultSuggestions } from '@ai-design-system/effects'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAnnouncementStore } from '@/stores/announcements'
import { apiClient } from '@/api/client'
import { useSubsiteWorkspaceAccess } from '@/composables/useSubsiteWorkspaceAccess'
import { runViewTransition } from '@/utils/viewTransition'
import { setLocale } from '@/i18n'
import {
  pearlDark,
  pearlDecoration,
  pearlDecorations,
  pearlDensity,
  pearlPalette,
  pearlPalettes,
  setPearlDark,
  setPearlDecoration,
  setPearlDensity,
  setPearlPalette,
} from '../appearance'

const open = defineModel<boolean>('open', { default: false })
const route = useRoute()
const router = useRouter()
const app = useAppStore()
const auth = useAuthStore()
const announcementStore = useAnnouncementStore()
const { canUseSubsiteWorkspace } = useSubsiteWorkspaceAccess()
const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

type CommandGroup = 'context' | 'intent' | 'model' | 'user' | 'admin' | 'appearance'

interface CommandItem {
  id: string
  label: string
  hint: string
  group: CommandGroup
  keywords: string
  icon: unknown
  secondary?: boolean
  run: () => void
}

interface PlazaSearchEntry {
  model: string
  platform: string
  minRate: string | null
}

const query = ref('')
const activeIndex = ref(0)
const showAllAppearance = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const liveModels = ref<PlazaSearchEntry[]>([])

let plazaCache: PlazaSearchEntry[] | null = null
let plazaPromise: Promise<PlazaSearchEntry[]> | null = null
let plazaCacheScopeKey = ''

function currentPlazaScopeKey(): string {
  return `${auth.user?.id ?? 0}:${app.subsiteId}:${app.cachedPublicSettings?.model_plaza_enabled ? 1 : 0}`
}

function loadPlazaModels(): Promise<PlazaSearchEntry[]> {
  if (app.cachedPublicSettings?.model_plaza_enabled === false) {
    plazaCache = []
    return Promise.resolve([])
  }
  const scopeKey = currentPlazaScopeKey()
  if (plazaCacheScopeKey !== scopeKey) {
    plazaCache = null
    plazaPromise = null
    plazaCacheScopeKey = scopeKey
  }
  if (plazaCache) return Promise.resolve(plazaCache)
  if (plazaPromise) return plazaPromise
  plazaPromise = apiClient
    .get<{ groups?: Array<{ platform?: string; rate_multiplier?: number; models?: Array<string | { model?: string; id?: string; name?: string }> }> }>('/model-plaza', {
      params: { timezone: 'Asia/Shanghai' },
    })
    .then(res => {
      const payload = res.data as unknown as { data?: { groups?: unknown[] }; groups?: unknown[] }
      const groups = (payload?.data?.groups || payload?.groups || []) as Array<{
        platform?: string
        rate_multiplier?: number
        models?: Array<string | { model?: string; id?: string; name?: string }>
      }>
      if (!Array.isArray(groups)) return []
      const map = new Map<string, { platform: string; minRate: number }>()
      for (const g of groups) {
        const plat = String(g?.platform || '').toUpperCase()
        const rate = typeof g?.rate_multiplier === 'number' && g.rate_multiplier > 0 ? g.rate_multiplier : Infinity
        for (const item of g?.models || []) {
          const id = typeof item === 'string' ? item : item?.model || item?.id || item?.name || ''
          if (!id) continue
          const prev = map.get(id)
          if (!prev) map.set(id, { platform: plat, minRate: rate })
          else if (rate < prev.minRate) prev.minRate = rate
        }
      }
      const list: PlazaSearchEntry[] = Array.from(map.entries()).map(([model, info]) => ({
        model,
        platform: info.platform,
        minRate: Number.isFinite(info.minRate) ? `${Number(info.minRate.toFixed(2))}×` : null,
      }))
      plazaCache = list
      return list
    })
    .catch(() => {
      plazaPromise = null
      return []
    })
  return plazaPromise
}

watch(
  () => [auth.user?.id ?? 0, app.subsiteId],
  () => {
    plazaCache = null
    plazaPromise = null
    liveModels.value = []
  },
)

const commands = computed<CommandItem[]>(() => {
  const zh = isZh.value
  const currentPath = route.path
  const go = (target: string | { path: string; query?: Record<string, string> }) => () => {
    open.value = false
    void router.push(target)
  }
  const emitIntent = (action: string, payload?: Record<string, unknown>) => {
    window.dispatchEvent(new CustomEvent('pearl:intent', { detail: { action, ...payload } }))
  }
  const copyEndpoint = (url: string, label: string) => () => {
    open.value = false
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(() => {
        app.showSuccess(zh ? `已复制${label}：${url}` : `Copied ${label}: ${url}`)
      }).catch(() => {
        app.showInfo(url)
      })
    } else {
      app.showInfo(url)
    }
  }

  // 上下文感知：根据当前所在路由置顶最相关的当前页动作
  const contextItems: CommandItem[] = []
  if (currentPath === '/keys') {
    contextItems.push({
      id: 'ctx-create-key',
      label: zh ? '在此页新建 API 密钥' : 'Create API Key Here',
      hint: zh ? '当前页 · 立即打开创建弹窗' : 'Current page',
      group: 'context',
      keywords: 'create key new token 新建 密钥 令牌 创建',
      icon: Plus,
      run: () => {
        open.value = false
        emitIntent('create-key')
      },
    })
  } else if (currentPath === '/purchase') {
    contextItems.push(
      {
        id: 'ctx-topup-100',
        label: zh ? '快捷选中充值 ¥100' : 'Quick select 100 top-up',
        hint: zh ? '当前页 · 自动预填金额' : 'Current page',
        group: 'context',
        keywords: '100 recharge topup 充值 快速',
        icon: CreditCard,
        run: () => {
          open.value = false
          emitIntent('select-amount', { amount: 100 })
        },
      },
      {
        id: 'ctx-my-orders',
        label: zh ? '查看我的充值订单' : 'View My Orders',
        hint: '/orders',
        group: 'context',
        keywords: 'orders history 订单 记录',
        icon: Wallet,
        run: go('/orders'),
      },
    )
  } else if (currentPath === '/redeem') {
    contextItems.push({
      id: 'ctx-focus-redeem',
      label: zh ? '立即输入兑换码' : 'Focus Redeem Input',
      hint: zh ? '当前页' : 'Current page',
      group: 'context',
      keywords: 'redeem focus code 兑换 卡密 输入',
      icon: Wallet,
      run: () => {
        open.value = false
        emitIntent('focus-redeem')
      },
    })
  }
  contextItems.push({
    id: 'ctx-reload-page',
    label: zh ? '刷新当前页面数据' : 'Refresh Current View Data',
    hint: currentPath,
    group: 'context',
    keywords: 'refresh reload sync 刷新 重载 同步',
    icon: RefreshCw,
    run: () => {
      open.value = false
      const refreshEvent = new CustomEvent('pearl:refresh', { cancelable: true, detail: { path: currentPath } })
      const handledRefresh = !window.dispatchEvent(refreshEvent)
      const intentEvent = new CustomEvent('pearl:intent', { cancelable: true, detail: { action: 'refresh', path: currentPath } })
      const handledIntent = !window.dispatchEvent(intentEvent)
      if (!handledRefresh && !handledIntent) {
        void Promise.allSettled([
          app.fetchPublicSettings(true),
          auth.isAuthenticated ? auth.refreshUser?.() : Promise.resolve(),
        ])
        app.showInfo(zh ? '已同步当前工作区数据' : 'Workspace data synced')
      }
    },
  })

  // 意图驱动业务指令（直达核心高频工作流）
  const intentItems: CommandItem[] = [
    ...(currentPath !== '/keys'
      ? [{
          id: 'intent-create-key',
          label: zh ? '新建 API 密钥' : 'Create New API Key',
          hint: zh ? '意图直达 · /keys' : 'Intent · /keys',
          group: 'intent' as const,
          keywords: 'create key new api token key 新建 创建 密钥 令牌 接入',
          icon: Plus,
          run: go({ path: '/keys', query: { action: 'create' } }),
        }]
      : []),
    ...(app.cachedPublicSettings?.payment_enabled !== false
      ? [{
          id: 'intent-topup-100',
          label: zh ? '快速充值 ¥100' : 'Quick Top Up 100',
          hint: zh ? '意图直达 · 预填金额' : 'Intent · Pre-filled',
          group: 'intent' as const,
          keywords: 'recharge topup pay money 充钱 充值 余额 钱包 100 续费',
          icon: CreditCard,
          run: () => {
            open.value = false
            if (currentPath === '/purchase') emitIntent('select-amount', { amount: 100 })
            else void router.push({ path: '/purchase', query: { amount: '100' } })
          },
        }]
      : []),
    {
      id: 'intent-redeem-code',
      label: zh ? '兑换余额卡密 / CDK' : 'Redeem Balance Code',
      hint: zh ? '意图直达 · 充值/兑换' : 'Intent · Redeem',
      group: 'intent',
      keywords: 'redeem cdk code coupon 卡密 兑换 兑换码 激活',
      icon: Wallet,
      run: () => {
        open.value = false
        if (currentPath === '/redeem' || currentPath === '/purchase') emitIntent('focus-redeem')
        else if (app.cachedPublicSettings?.payment_enabled !== false) void router.push({ path: '/purchase', query: { tab: 'redeem', focus: 'code' } })
        else void router.push({ path: '/redeem', query: { focus: 'code' } })
      },
    },
    ...(announcementStore.unreadCount > 0
      ? [{
          id: 'intent-mark-all-read',
          label: zh ? `将全部未读公告标为已读（${announcementStore.unreadCount} 条）` : `Mark all announcements read (${announcementStore.unreadCount})`,
          hint: zh ? '乐观即时更新' : 'Instant optimistic action',
          group: 'intent' as const,
          keywords: 'announcement read clear unread 公告 已读 清除 未读 通知',
          icon: Bell,
          run: () => {
            open.value = false
            void announcementStore.markAllAsRead()
              .then(() => app.showSuccess(zh ? '全部公告已标为已读' : 'All announcements marked as read'))
              .catch(() => app.showError(zh ? '标记公告失败，请重试' : 'Failed to mark announcements as read'))
          },
        }]
      : []),
    {
      id: 'copy-api-url',
      label: zh ? '复制 API 接口地址' : 'Copy API Base URL',
      hint: `${String(app.cachedPublicSettings?.api_base_url || app.apiBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`,
      group: 'intent',
      keywords: 'copy url base endpoint api 复制 地址 接口 接入',
      icon: Copy,
      run: () => {
        const base = String(app.cachedPublicSettings?.api_base_url || app.apiBaseUrl || window.location.origin).replace(/\/+$/, '').replace(/\/v1$/, '')
        return copyEndpoint(`${base}/v1`, zh ? 'API 接口地址' : 'API Base URL')()
      },
    },
    {
      id: 'copy-web-url',
      label: zh ? '复制当前访问地址' : 'Copy Site URL',
      hint: typeof window !== 'undefined' ? window.location.origin : '/',
      group: 'intent',
      keywords: 'copy url site web origin 复制 站点 地址 分享',
      icon: Copy,
      run: () => copyEndpoint(window.location.origin, zh ? '站点地址' : 'Site URL')(),
    },
    {
      id: 'toggle-locale',
      label: zh ? '切换界面语言为 English' : 'Switch language to 简体中文',
      hint: zh ? '当前：简体中文' : 'Current: English',
      group: 'intent',
      keywords: 'language locale zh en chinese english 语言 中文 英文 切换',
      icon: Languages,
      run: () => {
        open.value = false
        void setLocale(zh ? 'en' : 'zh')
      },
    },
  ]

  const items: CommandItem[] = [
    ...contextItems,
    ...intentItems,
    ...(auth.isAdmin
      ? [
          { id: 'admin-dash', label: zh ? '运营总览' : 'Admin Dashboard', hint: '/admin/dashboard', group: 'admin' as const, keywords: 'admin dashboard overview 仪表盘 总览 运营', icon: Gauge, run: go('/admin/dashboard') },
          { id: 'admin-accounts', label: zh ? '账号池管理' : 'Accounts Pool', hint: '/admin/accounts', group: 'admin' as const, keywords: 'accounts pool oauth key 账号 渠道池', icon: Server, run: go('/admin/accounts') },
          { id: 'admin-groups', label: zh ? '分组与计费策略' : 'Groups & Pricing', hint: '/admin/groups', group: 'admin' as const, keywords: 'groups pricing ultrafast 分组 倍率 计费 峰谷', icon: Layers3, run: go('/admin/groups') },
          { id: 'admin-usage', label: zh ? '全站使用记录' : 'Admin Usage Logs', hint: '/admin/usage', group: 'admin' as const, keywords: 'usage logs billing 用量 账单 记录', icon: Activity, run: go('/admin/usage') },
          { id: 'admin-users', label: zh ? '用户管理' : 'Users', hint: '/admin/users', group: 'admin' as const, keywords: 'users members 用户 会员', icon: Users, run: go('/admin/users') },
          { id: 'admin-health', label: zh ? '账号健康观测' : 'Account Health', hint: '/admin/account-health', group: 'admin' as const, keywords: 'health error 429 503 健康 异常', icon: ShieldAlert, run: go('/admin/account-health') },
          { id: 'admin-ops', label: zh ? 'OPS 监控面板' : 'OPS Monitor', hint: '/admin/ops', group: 'admin' as const, keywords: 'ops monitor latency 监控 延迟', icon: Activity, run: go('/admin/ops') },
          ...(app.subsiteEnabled
            ? [{ id: 'admin-subsites', label: zh ? '分站管理' : 'Subsites', hint: '/admin/subsites', group: 'admin' as const, keywords: 'subsite domain tenant 分站 域名 租户', icon: Globe, run: go('/admin/subsites') }]
            : []),
          ...(app.ticketEnabled
            ? [{ id: 'admin-tickets', label: zh ? '工单管理' : 'Tickets', hint: '/admin/tickets', group: 'admin' as const, keywords: 'ticket support工单 客服 售后', icon: MessageSquare, run: go('/admin/tickets') }]
            : []),
          ...(app.teamEnabled
            ? [{ id: 'admin-teams', label: zh ? '企业团队管理' : 'Enterprise Teams', hint: '/admin/teams', group: 'admin' as const, keywords: 'team enterprise org b2b 企业 团队 组织', icon: Users, run: go('/admin/teams') }]
            : []),
          { id: 'admin-settings', label: zh ? '系统设置' : 'System Settings', hint: '/admin/settings', group: 'admin' as const, keywords: 'settings config 设置 配置', icon: Settings, run: go('/admin/settings') },
        ]
      : []),
    { id: 'user-dash', label: zh ? '个人工作台' : 'User Dashboard', hint: '/dashboard', group: 'user', keywords: 'dashboard home workbench 工作台 总览 首页', icon: Gauge, run: go('/dashboard') },
    { id: 'user-keys', label: zh ? 'API 密钥管理' : 'API Keys', hint: '/keys', group: 'user', keywords: 'keys token api 密钥 接入', icon: KeyRound, run: go('/keys') },
    ...(app.cachedPublicSettings?.model_plaza_enabled !== false
      ? [{ id: 'user-plaza', label: zh ? '模型广场与比价' : 'Model Plaza', hint: '/model-plaza', group: 'user' as const, keywords: '/model-plaza models plaza pricing catalog 模型 广场 价格 比价', icon: Sparkles, run: go('/model-plaza') }]
      : []),
    ...(app.cachedPublicSettings?.channel_monitor_enabled !== false
      ? [{ id: 'user-monitor', label: zh ? '渠道健康监控' : 'Channel Monitor', hint: '/monitor', group: 'user' as const, keywords: '/monitor monitor channel status 渠道 监控 状态', icon: Activity, run: go('/monitor') }]
      : []),
    { id: 'user-usage', label: zh ? '我的使用记录' : 'My Usage', hint: '/usage', group: 'user', keywords: '/usage usage history tokens 用量 明细 消耗', icon: Layers3, run: go('/usage') },
    ...(app.cachedPublicSettings?.payment_enabled !== false
      ? [{ id: 'user-purchase', label: zh ? (app.isSubsite ? '余额充值' : '余额充值 / 订阅') : (app.isSubsite ? 'Top Up Balance' : 'Top Up & Plans'), hint: '/purchase', group: 'user' as const, keywords: 'purchase recharge billing topup 充值 购买 订阅 钱包', icon: CreditCard, run: go('/purchase') }]
      : []),
    { id: 'user-redeem', label: zh ? '兑换码中心' : 'Redeem Code', hint: '/redeem', group: 'user', keywords: 'redeem cdk code 兑换码 卡密', icon: Wallet, run: go('/redeem') },
    ...(app.cachedPublicSettings?.game_enabled !== false
      ? [{ id: 'user-game', label: zh ? '游戏中心' : 'Game Center', hint: '/activities/game', group: 'user' as const, keywords: 'game haolema bunker 游戏中心 薅乐马 算力地堡 扭蛋', icon: Sparkles, run: go('/activities/game') }]
      : []),
    ...(app.cachedPublicSettings?.studio_enabled !== false
      ? [{ id: 'user-studio', label: zh ? 'AI 创作工坊' : 'AI Studio', hint: '/studio', group: 'user' as const, keywords: 'studio image video canvas 创作 工坊 画图 视频', icon: Palette, run: go('/studio') }]
      : []),
    ...(app.ticketEnabled
      ? [{ id: 'user-tickets', label: zh ? '工单中心' : 'My Tickets', hint: '/tickets', group: 'user' as const, keywords: 'ticket support feedback 工单 客服 反馈', icon: MessageSquare, run: go('/tickets') }]
      : []),
    ...(app.teamEnabled && !app.isSubsite && !canUseSubsiteWorkspace.value
      ? [{ id: 'user-team', label: zh ? '企业团队' : 'Enterprise Team', hint: '/team', group: 'user' as const, keywords: 'team enterprise org quota 企业 团队 配额', icon: Users, run: go('/team') }]
      : []),
    ...(app.subsiteEnabled && !app.isSubsite
      ? [
          ...(canUseSubsiteWorkspace.value
            ? [
                { id: 'user-subsite-admin', label: zh ? '分站工作台 · 总览' : 'Subsite Console · Overview', hint: '/subsite-admin', group: 'user' as const, keywords: '/subsite-admin /subsite-admin/overview subsite domain brand console 分站 工作台 总览 自营', icon: Globe, run: go('/subsite-admin/overview') },
                { id: 'user-subsite-site', label: zh ? '分站 · 品牌与域名' : 'Subsite · Brand & Domains', hint: '/subsite-admin/site', group: 'user' as const, keywords: 'subsite logo brand domain 分站 品牌 logo 域名', icon: Globe, run: go('/subsite-admin/site') },
                { id: 'user-subsite-channels', label: zh ? '分站 · 渠道与自营' : 'Subsite · Channels & Self-Operated', hint: '/subsite-admin/channels', group: 'user' as const, keywords: 'subsite channels self-operated 分站 渠道 自营', icon: Server, run: go('/subsite-admin/channels') },
                { id: 'user-subsite-users', label: zh ? '分站 · 下级用户' : 'Subsite · Downstream Users', hint: '/subsite-admin/users', group: 'user' as const, keywords: 'subsite users bonus 分站 用户 改价 赠金', icon: Users, run: go('/subsite-admin/users') },
                { id: 'user-subsite-finance', label: zh ? '分站 · 财务与赠金码' : 'Subsite · Finance & Bonus Codes', hint: '/subsite-admin/finance', group: 'user' as const, keywords: 'subsite finance bonus codes 分站 财务 佣金 赠金码', icon: Wallet, run: go('/subsite-admin/finance') },
                { id: 'user-subsite-support', label: zh ? '分站 · 公告工单日志' : 'Subsite · Announcements & Tickets', hint: '/subsite-admin/support', group: 'user' as const, keywords: 'subsite support tickets audit 分站 公告 工单 日志', icon: MessageSquare, run: go('/subsite-admin/support') },
              ]
            : []),
          ...(app.subsiteSelfApplyEnabled && !canUseSubsiteWorkspace.value
            ? [{ id: 'user-subsite-apply', label: zh ? '申请开通分站' : 'Apply for Subsite', hint: '/subsite-apply', group: 'user' as const, keywords: 'subsite apply 开通 分站 申请', icon: Server, run: go('/subsite-apply') }]
            : []),
        ]
      : []),
    { id: 'public-docs', label: zh ? '开发者接入文档' : 'Developer Docs', hint: '/docs', group: 'user', keywords: 'docs guide sdk codex claude 文档 教程', icon: BookOpen, run: go('/docs') },
    {
      id: 'toggle-theme',
      label: zh ? (pearlDark.value ? '切换到浅色模式' : '切换到深色模式') : (pearlDark.value ? 'Switch to light mode' : 'Switch to dark mode'),
      hint: zh ? '外观偏好' : 'Appearance',
      group: 'appearance',
      keywords: 'theme dark light mode night 深色 浅色 夜间 护眼 主题 外观',
      icon: pearlDark.value ? Sun : Moon,
      run: () => {
        open.value = false
        runViewTransition(() => setPearlDark(!pearlDark.value))
      },
    },
    {
      id: 'toggle-density',
      label: zh
        ? (pearlDensity.value === 'compact' ? '切换到舒适信息密度' : '切换到紧凑高密工作台')
        : (pearlDensity.value === 'compact' ? 'Switch to comfortable density' : 'Switch to compact workbench'),
      hint: pearlDensity.value === 'compact' ? (zh ? '当前紧凑' : 'Compact') : (zh ? '当前舒适' : 'Comfortable'),
      group: 'appearance',
      keywords: 'density compact comfortable 密度 紧凑 舒适 工作台',
      icon: Layers3,
      run: () => {
        setPearlDensity(pearlDensity.value === 'compact' ? 'comfortable' : 'compact')
        open.value = false
      },
    },
    ...pearlDecorations.map(item => {
      const active = pearlDecoration.value === item.value
      return {
        id: `decoration-${item.value}`,
        label: zh ? `物理肌理 · ${item.label}` : `Texture · ${item.labelEn}`,
        hint: active ? (zh ? `当前 · ${item.description}` : 'Active') : item.description,
        group: 'appearance' as const,
        secondary: true,
        keywords: `decoration texture paper brushed grid fluted halftone 肌理 质感 纹理 外观 主题 ${item.label} ${item.labelEn} ${item.value}`,
        icon: active ? Check : Sparkles,
        run: () => {
          setPearlDecoration(item.value)
          open.value = false
        },
      }
    }),
    ...pearlPalettes.map(palette => {
      const active = pearlPalette.value === palette.id
      return {
        id: `palette-${palette.id}`,
        label: zh ? `切换风格 · ${palette.name}` : `Style · ${palette.nameEn}`,
        hint: active ? (zh ? `当前 · ${palette.layoutHint}` : `Active · ${palette.layoutHintEn}`) : (zh ? palette.layoutHint : palette.layoutHintEn),
        group: 'appearance' as const,
        secondary: true,
        keywords: `palette style layout theme 配色 风格 布局 皮肤 外观 主题 ${palette.name} ${palette.nameEn} ${palette.layoutHint} ${palette.id}`,
        icon: active ? Check : Palette,
        run: () => {
          open.value = false
          runViewTransition(() => setPearlPalette(palette.id))
        },
      }
    }),
  ]
  return items
})

const secondaryAppearanceCount = computed(() => commands.value.filter(item => item.secondary).length)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) {
    return commands.value.filter(item => showAllAppearance.value || !item.secondary)
  }
  const tokens = q.split(/\s+/).filter(Boolean)
  const baseMatches = commands.value.filter(item => {
    const haystack = `${item.label} ${item.hint} ${item.keywords}`.toLowerCase()
    return tokens.every(tok => haystack.includes(tok))
  })
  if (q.length < 2 || !liveModels.value.length) return baseMatches
  const modelMatches: CommandItem[] = liveModels.value
    .filter(m => tokens.every(tok => `${m.model} ${m.platform}`.toLowerCase().includes(tok)))
    .slice(0, 6)
    .map(m => ({
      id: `plaza-model-${m.model}`,
      label: m.model,
      hint: [m.platform, m.minRate, isZh.value ? '直达报价' : 'Plaza quote'].filter(Boolean).join(' · '),
      group: 'model' as const,
      keywords: `${m.model} ${m.platform}`,
      icon: Sparkles,
      run: () => {
        open.value = false
        void router.push({ path: '/model-plaza', query: { q: m.model } })
      },
    }))
  return [...modelMatches, ...baseMatches]
})

const zeroResultSuggestions = computed<CommandItem[]>(() => {
  const raw = query.value.trim()
  if (!raw || filtered.value.length > 0) return []
  const modelItems: CommandItem[] = liveModels.value.map(m => ({
    id: `plaza-suggest-${m.model}`,
    label: m.model,
    hint: [m.platform, m.minRate, isZh.value ? '直达报价' : 'Plaza quote'].filter(Boolean).join(' · '),
    group: 'model' as const,
    keywords: `${m.model} ${m.platform}`,
    icon: Sparkles,
    run: () => {
      open.value = false
      void router.push({ path: '/model-plaza', query: { q: m.model } })
    },
  }))
  return findZeroResultSuggestions(raw, [...commands.value, ...modelItems], {
    limit: 4,
    minScore: 0.24,
    getText: item => [item.label, item.hint, item.keywords],
  })
})

const GROUP_LABELS: Record<CommandGroup, { zh: string; en: string }> = {
  context: { zh: '当前页快捷动作', en: 'On This Page' },
  intent: { zh: '常用业务指令', en: 'Quick Intents' },
  model: { zh: '实时模型报价', en: 'Live Model Quotes' },
  user: { zh: '工作区导航', en: 'Workspace' },
  admin: { zh: '运营与管理', en: 'Administration' },
  appearance: { zh: '外观与显示', en: 'Appearance' },
}

const groupedFiltered = computed(() => {
  const order: CommandGroup[] = ['model', 'context', 'intent', 'user', 'admin', 'appearance']
  const buckets = new Map<CommandGroup, Array<{ item: CommandItem; flatIndex: number }>>()
  filtered.value.forEach((item, flatIndex) => {
    const arr = buckets.get(item.group) || []
    arr.push({ item, flatIndex })
    buckets.set(item.group, arr)
  })
  return order
    .filter(group => buckets.has(group))
    .map(group => ({
      group,
      label: isZh.value ? GROUP_LABELS[group].zh : GROUP_LABELS[group].en,
      entries: buckets.get(group)!,
    }))
})

watch(filtered, list => {
  if (activeIndex.value >= list.length) activeIndex.value = 0
})

watch(activeIndex, async () => {
  await nextTick()
  listRef.value?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
})

let suppressCloseAutoFocus = false

function runCommand(item?: CommandItem) {
  if (!item) return
  suppressCloseAutoFocus = true
  item.run()
}

function onDialogCloseAutoFocus(event: Event) {
  if (suppressCloseAutoFocus) {
    event.preventDefault()
    suppressCloseAutoFocus = false
  }
}

watch(open, async isOpen => {
  if (!isOpen) return
  suppressCloseAutoFocus = false
  query.value = ''
  activeIndex.value = 0
  showAllAppearance.value = false
  if (!liveModels.value.length) {
    void loadPlazaModels().then(list => {
      if (list.length) liveModels.value = list
    })
  }
  await nextTick()
  inputRef.value?.focus()
})

function onPaletteKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape' && query.value.trim()) {
    event.preventDefault()
    event.stopPropagation()
    query.value = ''
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (filtered.value.length) activeIndex.value = (activeIndex.value + 1) % filtered.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (filtered.value.length) activeIndex.value = (activeIndex.value - 1 + filtered.value.length) % filtered.value.length
  } else if (event.key === 'Enter') {
    event.preventDefault()
    runCommand(filtered.value[activeIndex.value])
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="pearl-cmd-overlay" />
      <DialogContent class="pearl-ui pearl-cmd-dialog" :aria-describedby="undefined" @close-auto-focus="onDialogCloseAutoFocus">
        <DialogTitle class="sr-only">{{ isZh ? '快捷命令与页面跳转' : 'Quick command palette' }}</DialogTitle>
        <div class="pearl-cmd-input-row">
          <Search :size="16" class="pearl-cmd-search-icon" aria-hidden="true" />
          <input
            ref="inputRef"
            v-model="query"
            type="search"
            role="combobox"
            :aria-expanded="open"
            aria-controls="pearl-cmd-listbox"
            :aria-activedescendant="filtered[activeIndex] ? `pearl-cmd-opt-${activeIndex}` : undefined"
            class="pearl-cmd-input"
            :placeholder="isZh ? '搜索页面、在线模型报价、复制接口地址或切换配色…' : 'Search pages, live model quotes, copy API URL, or switch palette…'"
            :aria-label="isZh ? '搜索命令或页面' : 'Search commands or pages'"
            @keydown="onPaletteKeydown"
          />
          <button type="button" class="pearl-icon-button" :aria-label="isZh ? '关闭命令面板' : 'Close'" @click="open = false">
            <X :size="16" />
          </button>
        </div>
        <div id="pearl-cmd-listbox" ref="listRef" class="pearl-cmd-list" role="listbox">
          <template v-for="section in groupedFiltered" :key="section.group">
            <div class="pearl-cmd-group-label" role="presentation">{{ section.label }}</div>
            <button
              v-for="entry in section.entries"
              :id="`pearl-cmd-opt-${entry.flatIndex}`"
              :key="entry.item.id"
              type="button"
              role="option"
              class="pearl-cmd-item"
              :aria-selected="entry.flatIndex === activeIndex"
              :data-active="entry.flatIndex === activeIndex || undefined"
              @mouseenter="activeIndex = entry.flatIndex"
              @click="runCommand(entry.item)"
            >
              <span class="pearl-cmd-item-icon"><component :is="entry.item.icon" :size="16" /></span>
              <span class="pearl-cmd-item-copy">
                <strong>{{ entry.item.label }}</strong>
                <small>{{ entry.item.hint }}</small>
              </span>
              <ArrowRight v-if="entry.flatIndex === activeIndex" :size="14" class="pearl-cmd-arrow" />
            </button>
          </template>
          <button
            v-if="!query.trim() && !showAllAppearance && secondaryAppearanceCount > 0"
            type="button"
            class="pearl-cmd-disclosure"
            @click="showAllAppearance = true"
          >
            {{ isZh ? `展开全部主题配色与物理肌理（+${secondaryAppearanceCount} 项）` : `Show all palettes & textures (+${secondaryAppearanceCount})` }}
          </button>
          <div v-if="!filtered.length" class="pearl-cmd-empty">
            <p>{{ isZh ? `未找到与“${query.trim()}”匹配的页面、模型或命令` : `No matching results for "${query.trim()}"` }}</p>
            <div v-if="zeroResultSuggestions.length" class="pearl-cmd-suggestions">
              <span class="pearl-cmd-suggestions-label">{{ isZh ? '猜你想找' : 'Did you mean' }}</span>
              <div class="pearl-cmd-suggestions-list">
                <button
                  v-for="suggestion in zeroResultSuggestions"
                  :key="suggestion.id"
                  type="button"
                  class="pearl-cmd-suggestion-chip"
                  @click="runCommand(suggestion)"
                >
                  <component :is="suggestion.icon" :size="13" aria-hidden="true" />
                  <span>{{ suggestion.label }}</span>
                </button>
              </div>
            </div>
            <div class="pearl-cmd-rescue-row">
              <button type="button" class="pearl-cmd-rescue-btn" @click="query = ''">{{ isZh ? '清空搜索查看全部入口' : 'Clear search' }}</button>
            </div>
          </div>
        </div>
        <div class="pearl-cmd-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> {{ isZh ? '选择' : 'Navigate' }}</span>
          <span><kbd>Enter</kbd> {{ isZh ? '执行' : 'Run' }}</span>
          <span><kbd>?</kbd> {{ isZh ? '全部快捷键' : 'Shortcuts' }}</span>
          <span><kbd>Esc</kbd> {{ isZh ? '关闭' : 'Close' }}</span>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
.pearl-cmd-overlay {
  position: fixed;
  inset: 0;
  z-index: 220;
  background: color-mix(in oklab, var(--overlay, rgba(9, 13, 24, 0.72)) 88%, transparent);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  animation: pearl-soft-enter 160ms ease-out;
}
.pearl-cmd-dialog {
  position: fixed;
  top: min(16vh, 130px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 221;
  width: min(560px, calc(100vw - 24px));
  max-height: min(70dvh, 520px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--radius-overlay, 16px);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--pearl-edge), 0 24px 80px -16px rgba(0, 0, 0, 0.52);
  overflow: hidden;
  animation: pearl-cmd-in 220ms var(--craft-spring-soft, cubic-bezier(0.22, 1.12, 0.36, 1)) backwards;
}
@keyframes pearl-cmd-in {
  from { opacity: 0; transform: translate(-50%, -10px) scale(0.955); }
  to { opacity: 1; transform: translate(-50%, 0) scale(1); }
}
.pearl-cmd-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
  transition: border-color 160ms ease, background-color 160ms ease;
}
.pearl-cmd-input-row:focus-within {
  border-bottom-color: color-mix(in oklab, var(--accent) 42%, var(--border));
  background: color-mix(in oklab, var(--accent) 3%, transparent);
}
.pearl-cmd-search-icon { color: var(--accent); flex: none; }
.pearl-cmd-input {
  flex: 1;
  min-width: 0;
  padding: 2px 6px;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 14px;
  outline: none !important;
  box-shadow: none !important;
}
.pearl-cmd-input:focus,
.pearl-cmd-input:focus-visible {
  outline: none !important;
  box-shadow: none !important;
}
.pearl-cmd-input::placeholder { color: var(--muted); }
.pearl-cmd-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px;
  display: grid;
  gap: 3px;
}
.pearl-cmd-group-label {
  padding: 8px 10px 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  letter-spacing: 0.02em;
}
.pearl-cmd-group-label:first-child {
  padding-top: 2px;
}
.pearl-cmd-disclosure {
  width: 100%;
  margin-top: 4px;
  padding: 8px 12px;
  border: 1px dashed var(--border);
  border-radius: 9px;
  background: var(--surface-soft);
  color: var(--muted);
  font-size: 12.5px;
  text-align: center;
  cursor: pointer;
  transition: border-color 140ms ease, color 140ms ease;
}
.pearl-cmd-disclosure:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.pearl-cmd-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease, transform 240ms var(--craft-spring, cubic-bezier(0.22, 1.24, 0.36, 1));
}
.pearl-cmd-item:active {
  transform: scale(0.985);
  transition-duration: 75ms;
}
.pearl-cmd-item[data-active='true'] {
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-soft));
  border-color: color-mix(in srgb, var(--accent) 28%, var(--border));
}
.pearl-cmd-item-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--surface-soft);
  color: var(--accent);
  flex: none;
}
.pearl-cmd-item-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.pearl-cmd-item-copy strong { font-size: 13px; font-weight: 500; }
.pearl-cmd-item-copy small { font-size: 12.5px; color: var(--muted); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
.pearl-cmd-arrow { color: var(--accent); flex: none; }
.pearl-cmd-empty { padding: 24px 12px; text-align: center; color: var(--muted); font-size: 13px; }
.pearl-cmd-empty p { margin: 0 0 10px; }
.pearl-cmd-suggestions { display: grid; gap: 8px; margin: 0 auto 14px; max-width: 440px; }
.pearl-cmd-suggestions-label { font-size: 11.5px; color: var(--muted); }
.pearl-cmd-suggestions-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.pearl-cmd-suggestion-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  color: var(--text);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}
.pearl-cmd-suggestion-chip:hover {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in oklab, var(--accent) 10%, var(--surface));
}
.pearl-cmd-rescue-row { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
.pearl-cmd-rescue-btn {
  min-height: 32px;
  padding: 5px 14px;
  border-radius: 8px;
  border: 1px solid color-mix(in oklab, var(--accent) 52%, var(--border));
  background: color-mix(in oklab, var(--accent) 18%, var(--surface));
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.pearl-cmd-rescue-btn:hover {
  background: color-mix(in oklab, var(--accent) 26%, var(--surface));
}
.pearl-cmd-footer {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 9px 14px;
  border-top: 1px solid var(--border);
  background: var(--pearl-field, var(--surface-soft));
  color: var(--muted);
  font-size: 12.5px;
}
.pearl-cmd-footer kbd {
  display: inline-block;
  margin-right: 4px;
  padding: 2px 5px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--surface);
  font: 10px/1.2 ui-monospace, SFMono-Regular, Consolas, monospace;
}
@media (prefers-reduced-motion: reduce) {
  .pearl-cmd-overlay, .pearl-cmd-dialog { animation: none !important; }
}
</style>
