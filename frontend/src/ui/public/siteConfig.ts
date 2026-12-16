import { computed, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { sanitizeUrl } from '@/utils/url'

export type SiteSection = 'capabilities' | 'workflow' | 'faq'
export interface SiteConfig {
  schemaVersion: 1
  template: 'editorial' | 'minimal'
  brand: { name: string; logo: string }
  hero: { eyebrow: string; title: string; emphasis: string; description: string }
  navigation: Array<{ label: string; href: string }>
  sections: SiteSection[]
  media: { enabled: boolean; video: string; poster: string }
  background: { interactive: boolean }
  capabilities: Array<{ title: string; text: string; page: string }>
  steps: Array<{ title: string; text: string; href: string }>
  faq: Array<{ question: string; answer: string }>
  footer: string
}
export const defaultSiteConfig: SiteConfig = {
  schemaVersion: 1, template: 'editorial', brand: { name: '', logo: '' },
  hero: { eyebrow: 'ONE CONNECTION / MORE POSSIBILITIES', title: '让想法，', emphasis: '从这里接通。', description: '文本、图像与视频，从一个 API 入口开始。选择适合你的模型与分组，把时间留给创造。' },
  navigation: [
    { label: '首页', href: '/' },
    { label: '模型广场', href: '/catalog' },
    { label: 'AI 生图', href: '/image/' },
    { label: 'AI 视频', href: '/video/' },
    { label: '桌面助手', href: '/docs?page=ohlao-assistant' },
    { label: 'Agent 接入', href: '/docs?page=agent-setup' },
    { label: '文档', href: '/docs' }
  ],
  sections: ['capabilities', 'workflow', 'faq'],
  media: { enabled: true, video: '', poster: '' },
  background: { interactive: true }, footer: 'BUILD SOMETHING THAT MATTERS.',
  capabilities: [
    { title: '对话与推理', text: 'Chat Completions、Responses 与 Messages，按模型选择接入协议。', page: 'chat-completions' },
    { title: '图像创作', text: '从提示词开始生成，或把已有图像交给支持编辑的模型。', page: 'image-generation' },
    { title: '视频与运动', text: '提交生成任务、查询进度，再取回完成的视频。', page: 'video-generation' }
  ],
  steps: [
    { title: '选择模型', text: '在模型广场比较可用平台、分组和价格。', href: '/catalog' },
    { title: '创建密钥', text: '在控制台为应用创建 API Key，绑定适用分组。', href: '/keys' },
    { title: '开始调用', text: '复制示例，替换 Base URL、模型 ID 和环境变量。', href: '/docs?page=quick-start' }
  ],
  faq: [
    { question: '如何开始使用？', answer: '一把 API 密钥原生直连 Claude、GPT、Gemini、Grok、DeepSeek、GLM、Kimi 等全系主流模型，完整透传原生协议，一行配置即可接入。' },
    { question: '如何控制成本？', answer: '固定月费、无限调用，成本始终可控。模型广场展示当前模型与分组价格，具体套餐内容在充值 / 订阅中查看；余额与使用记录在控制台查看。' },
    { question: '可以直接使用现有客户端吗？', answer: '支持自定义地址和密钥的兼容客户端可以接入。控制台连接指引提供配置，文档也包含 Codex 与 Claude Code 接入说明。' }
  ]
}
const text = (value: unknown, fallback: string, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : fallback
export function safeSiteLink(value: unknown): string {
  if (typeof value !== 'string' || /[\\\r\n]/.test(value)) return ''
  return sanitizeUrl(value.trim(), { allowRelative: true })
}
export function parseSiteConfig(raw: unknown): SiteConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return structuredClone(defaultSiteConfig)
  const r = raw as Record<string, any>
  if (r.schemaVersion !== 1) return structuredClone(defaultSiteConfig)
  const d = defaultSiteConfig
  const sectionIds = new Set<SiteSection>(['capabilities', 'workflow', 'faq'])
  return {
    schemaVersion: 1, template: r.template === 'minimal' ? 'minimal' : 'editorial',
    brand: { name: text(r.brand?.name, '', 60), logo: safeSiteLink(r.brand?.logo) },
    hero: { eyebrow: text(r.hero?.eyebrow, d.hero.eyebrow, 80), title: text(r.hero?.title, d.hero.title, 100), emphasis: text(r.hero?.emphasis, d.hero.emphasis, 100), description: text(r.hero?.description, d.hero.description) },
    navigation: Array.isArray(r.navigation) ? r.navigation.slice(0, 8).flatMap((item: any) => {
      const href = safeSiteLink(item?.href), label = text(item?.label, '', 30)
      return href && label ? [{ href, label }] : []
    }) : d.navigation,
    sections: Array.isArray(r.sections) ? [...new Set<SiteSection>(r.sections.filter((id: SiteSection) => sectionIds.has(id)))] : d.sections,
    media: { enabled: r.media?.enabled !== false, video: safeSiteLink(r.media?.video), poster: safeSiteLink(r.media?.poster) },
    background: { interactive: r.background?.interactive !== false }, footer: text(r.footer, d.footer, 120),
    capabilities: Array.isArray(r.capabilities) ? r.capabilities.slice(0, 6).map((c: any) => ({ title: text(c?.title, '', 80), text: text(c?.text, ''), page: /^[a-z-]+$/.test(c?.page) ? c.page : 'quick-start' })) : d.capabilities,
    steps: Array.isArray(r.steps) ? r.steps.slice(0, 6).map((s: any) => ({ title: text(s?.title, '', 80), text: text(s?.text, ''), href: safeSiteLink(s?.href) || '/docs' })) : d.steps,
    faq: Array.isArray(r.faq) ? r.faq.slice(0, 20).map((f: any) => ({ question: text(f?.question, '', 150), answer: text(f?.answer, '', 1500) })) : d.faq
  }
}
export function resolveApiBase(configured: string, origin: string): string {
  try {
    const url = new URL(configured.trim() || origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid URL')
    url.search = ''; url.hash = ''
    return url.toString().replace(/\/+$/, '').replace(/\/v1$/, '')
  } catch { return origin.replace(/\/+$/, '') }
}
const config = ref<SiteConfig>(structuredClone(defaultSiteConfig))
let loading: Promise<void> | undefined
export function usePublicSite() {
  const app = useAppStore()
  const injected = typeof window !== 'undefined'
    ? ((window as { __APP_CONFIG__?: { is_subsite?: boolean; site_name?: string; site_logo?: string } }).__APP_CONFIG__ || {})
    : {}
  const isSubsite = computed(() => Boolean(app.isSubsite || injected.is_subsite))
  if (!isSubsite.value && !loading && typeof window !== 'undefined') {
    loading = fetch('/site-config.json', { cache: 'no-cache', signal: AbortSignal.timeout(5000) })
      .then(async response => { if (response.ok) config.value = parseSiteConfig(await response.json()) })
      .catch(() => { /* Built-in template remains usable when an override is absent. */ })
  }
  return {
    config,
    name: computed(() => isSubsite.value ? (app.siteName || injected.site_name || 'API Gateway') : (config.value.brand.name || app.siteName || 'Sub2API')),
    logo: computed(() => isSubsite.value ? sanitizeUrl(app.siteLogo || injected.site_logo || '', { allowRelative: true, allowDataUrl: true }) : (config.value.brand.logo || sanitizeUrl(app.siteLogo || '', { allowRelative: true, allowDataUrl: true }))),
    apiBase: computed(() => resolveApiBase(app.apiBaseUrl || '', window.location.origin))
  }
}
