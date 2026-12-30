/**
 * Public site config domain — loads /site-config.json override cleanly inside
 * api/domains/ to satisfy check-boundaries.mjs (no bare fetch in app/components/features).
 * 1:1 mirror of Vue frontend/src/ui/public/siteConfig.ts.
 */
import { sanitizeUrl } from '@/lib/url'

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
  schemaVersion: 1,
  template: 'editorial',
  brand: { name: '', logo: '' },
  hero: {
    eyebrow: 'ONE CONNECTION / MORE POSSIBILITIES',
    title: '让想法，',
    emphasis: '从这里接通。',
    description: '文本、图像与视频，从一个 API 入口开始。选择适合你的模型与分组，把时间留给创造。',
  },
  navigation: [
    { label: '首页', href: '/' },
    { label: '模型广场', href: '/catalog' },
    { label: 'AI 生图', href: '/image' },
    { label: 'AI 视频', href: '/video' },
    { label: '桌面助手', href: '/docs/ohlao-assistant' },
    { label: 'Agent 接入', href: '/docs/agent-setup' },
    { label: '文档', href: '/docs' },
  ],
  sections: ['capabilities', 'workflow', 'faq'],
  media: { enabled: true, video: '', poster: '' },
  background: { interactive: true },
  footer: 'BUILD SOMETHING THAT MATTERS.',
  capabilities: [
    { title: '对话与推理', text: 'Chat Completions、Responses 与 Messages，按模型选择接入协议。', page: 'chat-completions' },
    { title: '图像创作', text: '从提示词开始生成，或把已有图像交给支持编辑的模型。', page: 'image-generation' },
    { title: '视频与运动', text: '提交生成任务、查询进度，再取回完成的视频。', page: 'video-generation' },
  ],
  steps: [
    { title: '选择模型', text: '在模型广场比较可用平台、分组和价格。', href: '/catalog' },
    { title: '创建密钥', text: '在控制台为应用创建 API Key，绑定适用分组。', href: '/keys' },
    { title: '开始调用', text: '复制示例，替换 Base URL、模型 ID 和环境变量。', href: '/docs/quick-start' },
  ],
  faq: [
    {
      question: '如何开始使用？',
      answer: '一把 API 密钥原生直连 Claude、GPT、Gemini、Grok、DeepSeek、GLM、Kimi 等全系主流模型，完整透传原生协议，一行配置即可接入。',
    },
    {
      question: '如何控制成本？',
      answer: '固定月费、无限调用，成本始终可控。模型广场展示当前模型与分组价格，具体套餐内容在充值 / 订阅中查看；余额与使用记录在控制台查看。',
    },
    {
      question: '可以直接使用现有客户端吗？',
      answer: '支持自定义地址和密钥的兼容客户端可以接入。控制台连接指引提供配置，文档也包含 Codex 与 Claude Code 接入说明。',
    },
  ],
}

const text = (value: unknown, fallback: string, max = 500) =>
  typeof value === 'string' ? value.trim().slice(0, max) : fallback

export function safeSiteLink(value: unknown): string {
  if (typeof value !== 'string' || /[\\\r\n]/.test(value)) return ''
  return sanitizeUrl(value.trim(), { allowRelative: true })
}

export function parseSiteConfig(raw: unknown): SiteConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return structuredClone(defaultSiteConfig)
  }
  const r = raw as Record<string, unknown>
  if (r.schemaVersion !== 1) return structuredClone(defaultSiteConfig)
  const d = defaultSiteConfig
  const sectionIds = new Set<SiteSection>(['capabilities', 'workflow', 'faq'])
  const brand = (r.brand ?? {}) as Record<string, unknown>
  const hero = (r.hero ?? {}) as Record<string, unknown>
  const media = (r.media ?? {}) as Record<string, unknown>
  const bg = (r.background ?? {}) as Record<string, unknown>

  return {
    schemaVersion: 1,
    template: r.template === 'minimal' ? 'minimal' : 'editorial',
    brand: { name: text(brand.name, '', 60), logo: safeSiteLink(brand.logo) },
    hero: {
      eyebrow: text(hero.eyebrow, d.hero.eyebrow, 80),
      title: text(hero.title, d.hero.title, 100),
      emphasis: text(hero.emphasis, d.hero.emphasis, 100),
      description: text(hero.description, d.hero.description),
    },
    navigation: Array.isArray(r.navigation)
      ? r.navigation.slice(0, 8).flatMap((item: Record<string, unknown>) => {
          const href = safeSiteLink(item?.href)
          const label = text(item?.label, '', 30)
          return href && label ? [{ href, label }] : []
        })
      : d.navigation,
    sections: Array.isArray(r.sections)
      ? [...new Set(r.sections.filter((id): id is SiteSection => sectionIds.has(id as SiteSection)))]
      : d.sections,
    media: {
      enabled: media.enabled !== false,
      video: safeSiteLink(media.video),
      poster: safeSiteLink(media.poster),
    },
    background: { interactive: bg.interactive !== false },
    footer: text(r.footer, d.footer, 120),
    capabilities: Array.isArray(r.capabilities)
      ? r.capabilities.slice(0, 6).map((c: Record<string, unknown>) => ({
          title: text(c?.title, '', 80),
          text: text(c?.text, ''),
          page: typeof c?.page === 'string' && /^[a-z-]+$/.test(c.page) ? c.page : 'quick-start',
        }))
      : d.capabilities,
    steps: Array.isArray(r.steps)
      ? r.steps.slice(0, 6).map((s: Record<string, unknown>) => ({
          title: text(s?.title, '', 80),
          text: text(s?.text, ''),
          href: safeSiteLink(s?.href) || '/docs',
        }))
      : d.steps,
    faq: Array.isArray(r.faq)
      ? r.faq.slice(0, 20).map((f: Record<string, unknown>) => ({
          question: text(f?.question, '', 150),
          answer: text(f?.answer, '', 1500),
        }))
      : d.faq,
  }
}

export function resolveApiBase(configured: string, origin: string): string {
  try {
    const url = new URL(configured.trim() || origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Invalid URL')
    }
    url.search = ''
    url.hash = ''
    return url.toString().replace(/\/+$/, '').replace(/\/v1$/, '')
  } catch {
    return origin.replace(/\/+$/, '')
  }
}

let cachedSiteConfig: SiteConfig | null = null
let pendingLoad: Promise<SiteConfig> | null = null

export async function getSiteConfig(isSubsite = false): Promise<SiteConfig> {
  if (isSubsite) return defaultSiteConfig
  if (cachedSiteConfig) return cachedSiteConfig
  if (typeof window === 'undefined' || typeof fetch !== 'function') return defaultSiteConfig
  if (!pendingLoad) {
    pendingLoad = fetch('/site-config.json', { cache: 'no-cache' })
      .then(async (res) => {
        if (!res.ok) return defaultSiteConfig
        const parsed = parseSiteConfig(await res.json())
        cachedSiteConfig = parsed
        return parsed
      })
      .catch(() => defaultSiteConfig)
      .finally(() => {
        pendingLoad = null
      })
  }
  return pendingLoad
}

export const siteConfigDomain = { getSiteConfig, defaultSiteConfig, resolveApiBase }
