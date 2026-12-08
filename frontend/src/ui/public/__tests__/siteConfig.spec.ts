import { describe, it, expect } from 'vitest'
import { parseSiteConfig, resolveApiBase, safeSiteLink } from '../siteConfig'
import { buildDocs, docSearchText } from '../docs'

describe('public site configuration', () => {
  it('falls back on invalid versions and keeps the user-owned marketing text', () => {
    expect(parseSiteConfig({ schemaVersion: 99 }).template).toBe('editorial')
    expect(parseSiteConfig(null).faq.some(f => f.answer.includes('固定月费、无限调用'))).toBe(true)
  })
  it('supports a replacement template, ordered sections and safe content', () => {
    const c = parseSiteConfig({ schemaVersion: 1, template: 'minimal', sections: ['faq', 'faq', 'invalid', 'workflow'], navigation: [{ label: 'Bad', href: 'javascript:alert(1)' }, { label: 'Docs', href: '/docs' }], faq: [{question:'Custom',answer:'Custom copy'}] })
    expect(c.sections).toEqual(['faq', 'workflow'])
    expect(c.template).toBe('minimal')
    expect(c.navigation).toEqual([{ label:'Docs', href:'/docs' }])
    expect(c.faq[0].question).toBe('Custom')
  })
  it.each(['javascript:alert(1)', '//other.invalid', '/\\evil.invalid', 'data:text/html,hi'])('blocks unsafe public links %s', value => expect(safeSiteLink(value)).toBe(''))
  it('normalizes SDK base URL without duplicate v1 or credentials', () => {
    expect(resolveApiBase('https://gateway.invalid/v1/', 'https://site.invalid')).toBe('https://gateway.invalid')
    expect(resolveApiBase('https://user:pass@gateway.invalid', 'https://site.invalid')).toBe('https://site.invalid')
  })
  it('generates unique, navigable original docs with instance-specific endpoints', () => {
    const pages = buildDocs('https://gateway.invalid')
    expect(new Set(pages.map(p => p.id)).size).toBe(pages.length)
    for (const page of pages) expect(new Set(page.sections.map(s => s.id)).size).toBe(page.sections.length)
    const source = JSON.stringify(pages)
    expect(source).toContain('https://gateway.invalid/v1/chat/completions')
    expect(source).not.toMatch(/sixoner|sub\.ohlaoo|sk-ohlao-|whatai|神马中转|赠送[^"。]{0,40}美元/)
    expect(pages.find(p => p.id === 'quick-start')?.sections[2].code).toHaveLength(3)
  })
  it('keeps tutorial links and table structures navigable', () => {
    const pages = buildDocs('https://gateway.invalid')
    const ids = new Set(pages.map(p => p.id))
    for (const page of pages) for (const section of page.sections) {
      for (const link of section.links || []) {
        const target = new URL(link.to, 'https://site.invalid')
        if (target.pathname === '/docs') expect(ids.has(target.searchParams.get('page') || 'quick-start'), link.to).toBe(true)
      }
      for (const row of section.table?.rows || []) expect(row).toHaveLength(section.table!.headers.length)
      for (const resource of section.resources || []) expect(new URL(resource.href).protocol).toBe('https:')
    }
    for (const id of ['account', 'api-keys', 'wallet', 'usage-records', 'membership', 'points-guide', 'cline', 'roo-code', 'cherry-studio', 'chatbox', 'dify', 'n8n', 'open-webui', 'cursor', 'sdk-tools']) {
      expect(ids.has(id), id).toBe(true)
    }
    expect(docSearchText(pages.find(p => p.id === 'wallet')!)).toContain('冻结金额')
    expect(docSearchText(pages.find(p => p.id === 'points-guide')!)).toContain('10 分钟')
  })
  it('includes OHLAO assistant guide & download on main site and hides them on subsites', () => {
    const mainPages = buildDocs('https://gateway.invalid')
    const assistant = mainPages.find(p => p.id === 'ohlao-assistant')
    expect(assistant).toBeDefined()
    const dls = assistant?.sections[0].downloads || []
    expect(dls.some(d => d.href === '/downloads/OHLAO-Assistant-v2.0.0-win-x64.zip')).toBe(true)
    expect(dls.some(d => d.href === '/downloads/OHLAO-Assistant-v2.0.0-mac-arm64.zip')).toBe(true)
    expect(dls.some(d => d.href === '/downloads/OHLAO-Assistant-v2.0.0-mac-x64.zip')).toBe(true)
    expect(docSearchText(assistant!)).toContain('magpie://import')

    const subsitePages = buildDocs('https://subsite.invalid', { isSubsite: true })
    expect(subsitePages.some(p => p.id === 'ohlao-assistant')).toBe(false)
    expect(JSON.stringify(subsitePages)).not.toContain('/downloads/')
  })
})
