import { ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

export interface PublicDocSeoOverride {
  slug: string
  title: string
  description: string
  found: boolean
}

export interface DocumentSeoInput {
  title?: string
  description?: string
  canonicalPath?: string
  robots: 'index, follow' | 'noindex, nofollow'
  ogType?: 'website' | 'article'
  isSubsite?: boolean
}

export const activePublicDocSeo = ref<PublicDocSeoOverride | null>(null)

export function setActivePublicDocSeo(override: PublicDocSeoOverride | null): void {
  activePublicDocSeo.value = override
}

export function resolveCanonicalOrigin(isSubsite = false): string {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return 'https://ohlaoai.com'
  }
  const host = window.location.hostname.toLowerCase()
  if (!isSubsite && (host === 'ohlaoai.com' || host === 'www.ohlaoai.com' || host === 'ohlao.cfd' || host === 'www.ohlao.cfd')) {
    return 'https://ohlaoai.com'
  }
  return window.location.origin.replace(/\/+$/, '')
}

function upsertMeta(selector: string, attrName: 'name' | 'property', attrVal: string, content: string): void {
  if (typeof document === 'undefined' || !document.head) return
  let el = document.head.querySelector<HTMLMetaElement>(selector)
  if (!content) {
    el?.remove()
    return
  }
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attrName, attrVal)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined' || !document.head) return
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!href) {
    el?.remove()
    return
  }
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

export function syncDocumentSeoHead(input: DocumentSeoInput): void {
  if (typeof document === 'undefined' || !document.head) return
  const origin = resolveCanonicalOrigin(Boolean(input.isSubsite))
  const isIndexable = input.robots === 'index, follow'
  const canonicalUrl = isIndexable && input.canonicalPath
    ? `${origin}${input.canonicalPath.startsWith('/') ? input.canonicalPath : `/${input.canonicalPath}`}`
    : ''

  upsertMeta('meta[name="robots"]', 'name', 'robots', input.robots)
  upsertMeta('meta[name="description"]', 'name', 'description', input.description || '')
  upsertCanonical(canonicalUrl)

  if (isIndexable) {
    const title = input.title || document.title
    upsertMeta('meta[property="og:type"]', 'property', 'og:type', input.ogType || 'website')
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', title)
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', input.description || '')
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl)
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title)
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', input.description || '')
  } else {
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', '')
  }
}

export function resolvePublicRouteSeo(
  route: Pick<RouteLocationNormalizedLoaded, 'path' | 'name' | 'params' | 'query'>,
  siteName: string | undefined,
  isSubsite = false,
): DocumentSeoInput {
  const brand = (siteName || '').trim() || 'OHLAO AI'
  const cleanPath = route.path.replace(/\/+$/, '') || '/'
  const effectivePath = cleanPath === '/home' ? '/' : cleanPath === '/model-plaza' ? '/catalog' : cleanPath

  if (effectivePath === '/') {
    return {
      title: isSubsite
        ? `${brand} - 多模型 AI API 网关`
        : `${brand} - 一站式多模型 AI API 网关 | Claude / GPT / Gemini / Grok 原生直连`,
      description: isSubsite
        ? `${brand} 提供稳定高效的多模型 AI API 聚合网关，兼容 OpenAI、Anthropic Messages 与 Gemini 原生协议。`
        : `${brand} 提供企业级多模型 AI API 网关，一把密钥原生直连 Claude、GPT、Gemini、Grok、DeepSeek 等全系模型，完整兼容 OpenAI、Anthropic Messages 与 Gemini 原生协议。`,
      canonicalPath: '/',
      robots: 'index, follow',
      ogType: 'website',
      isSubsite,
    }
  }

  if (effectivePath === '/catalog') {
    return {
      title: `模型广场与分组倍率价格 - ${brand}`,
      description: `浏览 ${brand} 全系可调用大模型清单、协议分组、输入输出与 Prompt 缓存单价倍率。`,
      canonicalPath: '/catalog',
      robots: 'index, follow',
      ogType: 'website',
      isSubsite,
    }
  }

  if (effectivePath === '/image' && !isSubsite) {
    return {
      title: `AI 生图与图像编辑创作台 - ${brand}`,
      description: '在线体验并接入多模型 AI 图像生成与图像编辑能力，提供标准 /v1/images API 端点。',
      canonicalPath: '/image',
      robots: 'index, follow',
      ogType: 'website',
      isSubsite,
    }
  }

  if (effectivePath === '/video' && !isSubsite) {
    return {
      title: `AI 视频生成创作台与接口 - ${brand}`,
      description: '使用多模型 AI 文生视频与图生视频能力，支持异步进度轮询与标准 /v1/videos API 接入。',
      canonicalPath: '/video',
      robots: 'index, follow',
      ogType: 'website',
      isSubsite,
    }
  }

  if (effectivePath === '/monitor') {
    return {
      title: `全站通道状态与模型可用性监控 - ${brand}`,
      description: `实时查看 ${brand} 各上游模型分组健康状态、连通性与响应表现。`,
      canonicalPath: '/monitor',
      robots: 'index, follow',
      ogType: 'website',
      isSubsite,
    }
  }

  if (effectivePath === '/docs' && !route.query.page) {
    return {
      title: `开发文档与接入指南 - ${brand}`,
      description: `${brand} 完整开发文档：涵盖快速开始、Claude Code、Codex、Gemini CLI、Cursor、Cline、Cherry Studio、Dify、n8n 与多模态 API 协议参考。`,
      canonicalPath: '/docs',
      robots: 'index, follow',
      ogType: 'website',
      isSubsite,
    }
  }

  const isDocPage =
    (effectivePath.startsWith('/docs/') && effectivePath !== '/docs/batch-image') ||
    (effectivePath === '/docs' && typeof route.query.page === 'string' && route.query.page.trim() !== '')

  if (isDocPage) {
    const slug =
      (typeof route.params.slug === 'string' && route.params.slug.trim()) ||
      (typeof route.query.page === 'string' && route.query.page.trim()) ||
      effectivePath.replace(/^\/docs\//, '')
    const docOverride = activePublicDocSeo.value
    if (docOverride && docOverride.slug === slug) {
      if (!docOverride.found) {
        return {
          title: `文档未找到 - ${brand}`,
          description: `${brand} 开发文档。`,
          robots: 'noindex, nofollow',
          ogType: 'website',
          isSubsite,
        }
      }
      return {
        title: `${docOverride.title} - 开发文档 - ${brand}`,
        description: docOverride.description,
        canonicalPath: `/docs/${docOverride.slug}`,
        robots: 'index, follow',
        ogType: 'article',
        isSubsite,
      }
    }
    return {
      title: `开发文档 - ${brand}`,
      description: `${brand} 开发文档与接入教程。`,
      canonicalPath: `/docs/${slug}`,
      robots: 'index, follow',
      ogType: 'article',
      isSubsite,
    }
  }

  return {
    description: `${brand} 多模型 AI API 网关控制台。`,
    robots: 'noindex, nofollow',
    ogType: 'website',
    isSubsite,
  }
}
