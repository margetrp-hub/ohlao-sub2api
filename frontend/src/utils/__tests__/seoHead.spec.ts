import { afterEach, describe, expect, it } from 'vitest'
import {
  resolvePublicRouteSeo,
  setActivePublicDocSeo,
  syncDocumentSeoHead,
} from '../seoHead'

describe('seoHead', () => {
  afterEach(() => {
    setActivePublicDocSeo(null)
    document.head.innerHTML = ''
  })

  it('resolves indexable SEO metadata for public pages and clean doc routes', () => {
    const home = resolvePublicRouteSeo({ path: '/', name: 'Home', params: {}, query: {} }, 'OHLAO AI', false)
    expect(home.robots).toBe('index, follow')
    expect(home.canonicalPath).toBe('/')
    expect(home.title).toContain('OHLAO AI')

    setActivePublicDocSeo({
      slug: 'claude-code',
      title: 'Claude Code 接入',
      description: '配置根地址与应用密钥，选择 Messages 兼容分组。',
      found: true,
    })
    const doc = resolvePublicRouteSeo(
      { path: '/docs/claude-code', name: 'PublicDocsPage', params: { slug: 'claude-code' }, query: {} },
      'OHLAO AI',
      false,
    )
    expect(doc.robots).toBe('index, follow')
    expect(doc.canonicalPath).toBe('/docs/claude-code')
    expect(doc.ogType).toBe('article')
    expect(doc.title).toBe('Claude Code 接入 - 开发文档 - OHLAO AI')
  })

  it('marks private, admin, and missing doc routes as noindex and clears stale canonical', () => {
    syncDocumentSeoHead({
      title: '首页',
      description: '公开描述',
      canonicalPath: '/',
      robots: 'index, follow',
    })
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toContain('/')

    const loginSeo = resolvePublicRouteSeo({ path: '/login', name: 'Login', params: {}, query: {} }, 'OHLAO AI', false)
    expect(loginSeo.robots).toBe('noindex, nofollow')
    syncDocumentSeoHead(loginSeo)
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow')

    setActivePublicDocSeo({ slug: 'missing', title: '', description: '', found: false })
    const missing = resolvePublicRouteSeo(
      { path: '/docs/missing', name: 'PublicDocsPage', params: { slug: 'missing' }, query: {} },
      'OHLAO AI',
      false,
    )
    expect(missing.robots).toBe('noindex, nofollow')

    const batchImage = resolvePublicRouteSeo(
      { path: '/docs/batch-image', name: 'BatchImageGuide', params: {}, query: {} },
      'OHLAO AI',
      false,
    )
    expect(batchImage.robots).toBe('noindex, nofollow')
  })
})
