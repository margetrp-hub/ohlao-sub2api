/**
 * Realistic OHLAO C-side workspace preview dataset (customer-facing copy only).
 */

export type LayoutVariant = 'a' | 'b' | 'c'
export type WorkspacePageId = 'dashboard' | 'keys' | 'usage' | 'purchase'
export type TimeRangeId = '24h' | '7d' | '30d'

export interface LayoutMeta {
  id: LayoutVariant
  shortLabel: string
  name: string
  dna: string
  benchmark: string
}

export const LAYOUT_OPTIONS: ReadonlyArray<LayoutMeta> = [
  {
    id: 'a',
    shortLabel: '架构 A',
    name: '全宽顶栏 · 主从分屏',
    dna: '顶栏导航 · Split Inspector',
    benchmark: 'Vercel / Stripe',
  },
  {
    id: 'b',
    shortLabel: '架构 B',
    name: '极窄图标轨 · Bento 拼图',
    dna: '56px 图标轨 · 居中命令舱',
    benchmark: 'Linear / Raycast',
  },
  {
    id: 'c',
    shortLabel: '架构 C',
    name: '上下文双侧栏 · 居中聚焦',
    dna: '双侧栏 · 960px 聚焦工作台',
    benchmark: 'OpenAI / Supabase',
  },
]

export interface PricingGroupOption {
  id: string
  name: string
  rate: string
  previousRate?: string
  priceChangeTag?: string
  provider: string
  cacheHint: string
  recommended?: boolean
}

export const PRICING_GROUPS: ReadonlyArray<PricingGroupOption> = [
  {
    id: 'g-176',
    name: '#176 GPT-6.3 Astra 专属',
    rate: '0.09x',
    previousRate: '0.12x',
    priceChangeTag: '48h 下调',
    provider: 'OpenAI',
    cacheHint: '高命中缓存',
    recommended: true,
  },
  {
    id: 'g-103',
    name: '#103 ChatGPT 稳定',
    rate: '0.08x',
    previousRate: '0.10x',
    priceChangeTag: '48h 下调',
    provider: 'OpenAI',
    cacheHint: '均衡吞吐',
  },
  {
    id: 'g-10',
    name: '#10 ChatGPT 不降智【高缓】',
    rate: '0.10x',
    provider: 'OpenAI',
    cacheHint: '长上下文优选',
  },
  {
    id: 'g-179',
    name: '#179 CC-活动组',
    rate: '0.15x',
    provider: 'Anthropic',
    cacheHint: 'Claude Code 专线',
  },
  {
    id: 'g-170',
    name: '#170 Gemini Ultra',
    rate: '0.55x',
    provider: 'Google',
    cacheHint: '百万上下文',
  },
]

export interface WorkspaceKeyItem {
  id: string
  name: string
  maskedKey: string
  fullSecret: string
  groupId: string
  active: boolean
  ipWhitelistEnabled: boolean
  ipCount: number
  todayRequests: number
  todayCostUsd: number
  monthUsedUsd: number
  monthLimitUsd: number
  concurrencyNow: number
  concurrencyLimit: number
  rpmNow: number
  rpmLimit: number
  cacheHitRate: number
  lastUsed: string
  sparkline: ReadonlyArray<number>
}

export const INITIAL_KEYS: ReadonlyArray<WorkspaceKeyItem> = [
  {
    id: 'key-1',
    name: 'prod-cursor-main',
    maskedKey: 'sk-ohlao-••••••••9f4a',
    fullSecret: 'sk-ohlao-live-7a91e204c8b34e1198c2d9f4a',
    groupId: 'g-176',
    active: true,
    ipWhitelistEnabled: true,
    ipCount: 3,
    todayRequests: 9420,
    todayCostUsd: 6.42,
    monthUsedUsd: 118.4,
    monthLimitUsd: 200,
    concurrencyNow: 3,
    concurrencyLimit: 30,
    rpmNow: 84,
    rpmLimit: 300,
    cacheHitRate: 94.6,
    lastUsed: '12 秒前',
    sparkline: [22, 31, 46, 52, 68, 74, 88, 79, 92, 96, 84, 91],
  },
  {
    id: 'key-2',
    name: 'agent-claude-code',
    maskedKey: 'sk-ohlao-••••••••3c8e',
    fullSecret: 'sk-ohlao-live-4e1189ab71c44028b1a93c8e',
    groupId: 'g-179',
    active: true,
    ipWhitelistEnabled: true,
    ipCount: 2,
    todayRequests: 4860,
    todayCostUsd: 4.88,
    monthUsedUsd: 86.2,
    monthLimitUsd: 150,
    concurrencyNow: 1,
    concurrencyLimit: 20,
    rpmNow: 42,
    rpmLimit: 180,
    cacheHitRate: 93.1,
    lastUsed: '28 秒前',
    sparkline: [14, 18, 25, 44, 59, 63, 55, 61, 70, 64, 58, 66],
  },
  {
    id: 'key-3',
    name: 'chat-web-stable',
    maskedKey: 'sk-ohlao-••••••••b712',
    fullSecret: 'sk-ohlao-live-91fa402b83e149c79012b712',
    groupId: 'g-103',
    active: true,
    ipWhitelistEnabled: false,
    ipCount: 0,
    todayRequests: 2940,
    todayCostUsd: 2.14,
    monthUsedUsd: 42.5,
    monthLimitUsd: 120,
    concurrencyNow: 0,
    concurrencyLimit: 25,
    rpmNow: 19,
    rpmLimit: 240,
    cacheHitRate: 91.2,
    lastUsed: '3 分钟前',
    sparkline: [19, 24, 21, 29, 34, 38, 30, 35, 39, 31, 28, 33],
  },
  {
    id: 'key-4',
    name: 'gemini-long-context',
    maskedKey: 'sk-ohlao-••••••••e05d',
    fullSecret: 'sk-ohlao-live-63cd920144f84725a67be05d',
    groupId: 'g-170',
    active: true,
    ipWhitelistEnabled: true,
    ipCount: 1,
    todayRequests: 840,
    todayCostUsd: 1.08,
    monthUsedUsd: 24.8,
    monthLimitUsd: 80,
    concurrencyNow: 0,
    concurrencyLimit: 15,
    rpmNow: 8,
    rpmLimit: 120,
    cacheHitRate: 88.4,
    lastUsed: '14 分钟前',
    sparkline: [6, 9, 12, 8, 15, 22, 18, 14, 19, 17, 13, 16],
  },
  {
    id: 'key-5',
    name: 'eval-night-runner',
    maskedKey: 'sk-ohlao-••••••••51ac',
    fullSecret: 'sk-ohlao-live-18be7745d9c2420ea40251ac',
    groupId: 'g-10',
    active: true,
    ipWhitelistEnabled: false,
    ipCount: 0,
    todayRequests: 360,
    todayCostUsd: 0.34,
    monthUsedUsd: 11.2,
    monthLimitUsd: 0,
    concurrencyNow: 0,
    concurrencyLimit: 10,
    rpmNow: 4,
    rpmLimit: 100,
    cacheHitRate: 90.5,
    lastUsed: '41 分钟前',
    sparkline: [4, 2, 18, 26, 12, 5, 3, 7, 14, 9, 6, 4],
  },
  {
    id: 'key-6',
    name: 'staging-sandbox-old',
    maskedKey: 'sk-ohlao-••••••••82f0',
    fullSecret: 'sk-ohlao-live-09ac331288d44f6281c582f0',
    groupId: 'g-103',
    active: false,
    ipWhitelistEnabled: true,
    ipCount: 1,
    todayRequests: 0,
    todayCostUsd: 0,
    monthUsedUsd: 3.1,
    monthLimitUsd: 30,
    concurrencyNow: 0,
    concurrencyLimit: 10,
    rpmNow: 0,
    rpmLimit: 60,
    cacheHitRate: 0,
    lastUsed: '2 天前',
    sparkline: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
]

export interface UsageSeriesBundle {
  labels: ReadonlyArray<string>
  tokensM: ReadonlyArray<number>
  cachedM: ReadonlyArray<number>
  costUsd: ReadonlyArray<number>
  savedUsd: ReadonlyArray<number>
  totalRequests: string
  totalTokens: string
  totalCost: string
  totalSaved: string
  cacheHit: string
}

export const USAGE_SERIES: Readonly<Record<TimeRangeId, UsageSeriesBundle>> = {
  '24h': {
    labels: ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
    tokensM: [2.4, 1.8, 1.5, 2.1, 4.9, 7.6, 6.8, 8.4, 9.2, 7.8, 6.4, 5.9],
    cachedM: [2.2, 1.6, 1.4, 1.9, 4.5, 7.1, 6.3, 7.9, 8.6, 7.2, 6.0, 5.5],
    costUsd: [0.52, 0.39, 0.34, 0.48, 1.12, 1.78, 1.56, 1.94, 2.18, 1.76, 1.46, 1.33],
    savedUsd: [1.44, 1.08, 0.92, 1.28, 3.1, 4.86, 4.32, 5.4, 5.94, 4.92, 4.16, 3.78],
    totalRequests: '18,420',
    totalTokens: '64.8M',
    totalCost: '$14.86',
    totalSaved: '$41.20',
    cacheHit: '92.8%',
  },
  '7d': {
    labels: ['12/23', '12/24', '12/25', '12/26', '12/27', '12/28', '12/29'],
    tokensM: [48.2, 54.6, 51.4, 62.8, 59.1, 67.4, 64.8],
    cachedM: [44.1, 50.4, 47.6, 58.2, 54.8, 62.9, 60.1],
    costUsd: [11.2, 12.6, 11.9, 14.4, 13.8, 15.6, 14.86],
    savedUsd: [31.2, 35.8, 33.4, 40.2, 37.9, 43.6, 41.2],
    totalRequests: '118,640',
    totalTokens: '408.3M',
    totalCost: '$94.36',
    totalSaved: '$263.30',
    cacheHit: '92.6%',
  },
  '30d': {
    labels: ['W1', 'W2', 'W3', 'W4', '本周'],
    tokensM: [264, 318, 356, 392, 408],
    cachedM: [241, 294, 329, 363, 378],
    costUsd: [62.4, 74.8, 82.9, 91.2, 94.36],
    savedUsd: [172.0, 208.4, 231.5, 254.0, 263.3],
    totalRequests: '492,180',
    totalTokens: '1.74B',
    totalCost: '$405.66',
    totalSaved: '$1,129.20',
    cacheHit: '92.4%',
  },
}

export interface UsageLogRow extends Record<string, unknown> {
  id: string
  time: string
  keyName: string
  groupId: string
  groupLabel: string
  model: string
  tokensLabel: string
  cachePct: string
  latencyMs: number
  costUsd: number
}

export const USAGE_LOG_ROWS: ReadonlyArray<UsageLogRow> = [
  {
    id: 'req-101',
    time: '13:08:42',
    keyName: 'prod-cursor-main',
    groupId: 'g-176',
    groupLabel: '#176 Astra 0.09x',
    model: 'gpt-6.3-astra',
    tokensLabel: '128.4K / 4.2K',
    cachePct: '96.1%',
    latencyMs: 412,
    costUsd: 0.0142,
  },
  {
    id: 'req-102',
    time: '13:08:19',
    keyName: 'agent-claude-code',
    groupId: 'g-179',
    groupLabel: '#179 CC 0.15x',
    model: 'claude-sonnet-4-6',
    tokensLabel: '94.2K / 3.8K',
    cachePct: '94.4%',
    latencyMs: 538,
    costUsd: 0.0218,
  },
  {
    id: 'req-103',
    time: '13:07:55',
    keyName: 'prod-cursor-main',
    groupId: 'g-176',
    groupLabel: '#176 Astra 0.09x',
    model: 'gpt-6.3-astra',
    tokensLabel: '86.0K / 2.1K',
    cachePct: '95.2%',
    latencyMs: 365,
    costUsd: 0.0089,
  },
  {
    id: 'req-104',
    time: '13:06:31',
    keyName: 'chat-web-stable',
    groupId: 'g-103',
    groupLabel: '#103 稳定 0.08x',
    model: 'gpt-5.4-codex',
    tokensLabel: '42.6K / 1.9K',
    cachePct: '91.8%',
    latencyMs: 298,
    costUsd: 0.0054,
  },
  {
    id: 'req-105',
    time: '13:05:14',
    keyName: 'gemini-long-context',
    groupId: 'g-170',
    groupLabel: '#170 Gemini 0.55x',
    model: 'gemini-3.5-pro',
    tokensLabel: '214.0K / 6.4K',
    cachePct: '89.0%',
    latencyMs: 684,
    costUsd: 0.0684,
  },
  {
    id: 'req-106',
    time: '13:04:02',
    keyName: 'agent-claude-code',
    groupId: 'g-179',
    groupLabel: '#179 CC 0.15x',
    model: 'claude-opus-4-6',
    tokensLabel: '112.5K / 5.1K',
    cachePct: '93.7%',
    latencyMs: 742,
    costUsd: 0.0492,
  },
  {
    id: 'req-107',
    time: '13:02:47',
    keyName: 'eval-night-runner',
    groupId: 'g-10',
    groupLabel: '#10 高缓 0.10x',
    model: 'gpt-5.4',
    tokensLabel: '64.2K / 1.4K',
    cachePct: '92.4%',
    latencyMs: 326,
    costUsd: 0.0076,
  },
  {
    id: 'req-108',
    time: '13:01:18',
    keyName: 'chat-web-stable',
    groupId: 'g-103',
    groupLabel: '#103 稳定 0.08x',
    model: 'gpt-5.4-codex',
    tokensLabel: '51.8K / 2.2K',
    cachePct: '90.6%',
    latencyMs: 311,
    costUsd: 0.0061,
  },
]

export const MODEL_SPEND_ITEMS = [
  { id: 'm-astra', label: 'gpt-6.3-astra', value: 6.42, formattedValue: '$6.42', hint: '43.2%', tone: 'accent' as const },
  { id: 'm-sonnet', label: 'claude-sonnet-4-6', value: 3.46, formattedValue: '$3.46', hint: '23.3%', tone: 'teal' as const },
  { id: 'm-codex', label: 'gpt-5.4-codex', value: 2.14, formattedValue: '$2.14', hint: '14.4%', tone: 'blue' as const },
  { id: 'm-opus', label: 'claude-opus-4-6', value: 1.76, formattedValue: '$1.76', hint: '11.8%', tone: 'amber' as const },
  { id: 'm-gemini', label: 'gemini-3.5-pro', value: 1.08, formattedValue: '$1.08', hint: '7.3%', tone: 'slate' as const },
]

export interface RechargePreset {
  amount: number
  bonusUsd: number
  tag?: string
}

export const RECHARGE_PRESETS: ReadonlyArray<RechargePreset> = [
  { amount: 10, bonusUsd: 0 },
  { amount: 30, bonusUsd: 1.5, tag: '+5%' },
  { amount: 50, bonusUsd: 3.5, tag: '+7%' },
  { amount: 100, bonusUsd: 8, tag: '推荐 +8%' },
  { amount: 300, bonusUsd: 30, tag: '+10%' },
  { amount: 500, bonusUsd: 60, tag: '尊享 +12%' },
]

export interface PaymentChannel {
  id: string
  brand: string
  last4: string
  feePct: number
  isDefault?: boolean
}

export const PAYMENT_CHANNELS: ReadonlyArray<PaymentChannel> = [
  { id: 'alipay', brand: '支付宝 Alipay', last4: '即时到账', feePct: 0, isDefault: true },
  { id: 'wechat', brand: '微信支付 WeChat', last4: '零手续费', feePct: 0 },
  { id: 'stripe', brand: 'Stripe Card', last4: 'Visa · 4242', feePct: 2.9 },
]

export const SUBSCRIPTION_PLANS = [
  {
    id: 'plan-dev',
    name: 'Developer Pro',
    price: '$29',
    period: '月',
    features: ['每月 $45 等值额度', '最高 30 并发请求', '全分组 92%+ 缓存共享', '工单优先响应'],
    ctaLabel: '选择此套餐',
  },
  {
    id: 'plan-team',
    name: 'Team Studio',
    price: '$99',
    period: '月',
    recommended: true,
    features: ['每月 $165 等值额度', '最高 80 并发请求', '独立密钥 IP 白名单策略', '专属低倍率活动通道'],
    ctaLabel: '立即升级',
  },
  {
    id: 'plan-scale',
    name: 'Scale Fleet',
    price: '$299',
    period: '月',
    features: ['每月 $520 等值额度', '最高 240 并发请求', '团队成员配额与账单归因', '7×24 专属技术支持'],
    ctaLabel: '选择此套餐',
  },
]

export const BILLING_LEDGER = [
  {
    id: 'ord-9042',
    summary: '支付宝充值 · 含赠金 $8.00',
    direction: 'in' as const,
    amount: '+$108.00',
    balanceAfter: '$501.28',
    timestamp: '2026-12-27 19:22',
  },
  {
    id: 'ord-9041',
    summary: '每日 API 消费结算（18,420 次）',
    direction: 'out' as const,
    amount: '-$14.86',
    balanceAfter: '$486.42',
    timestamp: '2026-12-29 13:00',
  },
  {
    id: 'ord-9039',
    summary: '微信充值 · 含赠金 $3.50',
    direction: 'in' as const,
    amount: '+$53.50',
    balanceAfter: '$412.60',
    timestamp: '2026-12-22 10:15',
  },
  {
    id: 'ord-9036',
    summary: '卡密兑换 · WINTER-PRO-2026',
    direction: 'in' as const,
    amount: '+$25.00',
    balanceAfter: '$374.10',
    timestamp: '2026-12-18 15:40',
  },
]

export const ENDPOINT_BASE_URL = 'https://api.ohlaoai.com/v1'

export function buildKeySnippets(secret: string, model: string) {
  return [
    {
      id: 'curl',
      label: 'cURL',
      code: `curl ${ENDPOINT_BASE_URL}/responses \\
  -H "Authorization: Bearer ${secret}" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${model}","input":"Summarize diff"}'`,
    },
    {
      id: 'ts',
      label: 'TypeScript',
      code: `import OpenAI from 'openai'

const client = new OpenAI({
  baseURL: '${ENDPOINT_BASE_URL}',
  apiKey: '${secret}',
})

const res = await client.responses.create({
  model: '${model}',
  input: 'Summarize diff',
})`,
    },
    {
      id: 'python',
      label: 'Python',
      code: `from openai import OpenAI

client = OpenAI(
    base_url="${ENDPOINT_BASE_URL}",
    api_key="${secret}",
)

res = client.responses.create(
    model="${model}",
    input="Summarize diff",
)`,
    },
  ]
}
