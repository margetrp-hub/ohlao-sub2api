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
        if (target.pathname.startsWith('/docs/')) expect(ids.has(target.pathname.slice('/docs/'.length)), link.to).toBe(true)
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
  it.each([false, true])('guides Codex users through native gateway setup before manual configuration (subsite: %s)', isSubsite => {
    const base = isSubsite ? 'https://tenant.invalid' : 'https://gateway.invalid'
    const pages = buildDocs(base, { isSubsite })
    const codex = pages.find(p => p.id === 'codex')!
    const instructions = codex.sections.find(s => s.id === 'gateway')!.byClient!
    expect(instructions.desktop).toContain('模型提供商')
    expect(instructions.desktop).not.toContain('/config')
    expect(instructions.cli).toContain('/config')
    const native = docSearchText({ ...codex, sections: codex.sections.slice(0, 2) })
    expect(native).toContain('chatgpt')
    expect(native).toContain('model providers')
    expect(native).toContain('add a gateway')
    expect(native).toContain('/config')
    expect(native).toContain(`${base}/v1`)
    expect(native).toContain('sub2api_api_key')
    const manual = codex.sections.find(s => s.id === 'config')!.code![0].code
    expect(manual).toContain(`base_url = "${base}/v1"`)
    expect(manual).toContain('wire_api = "responses"')
    expect(manual).toContain('env_key = "SUB2API_API_KEY"')
    expect(codex.sections.some(s => s.links?.some(l => l.to === '/usage'))).toBe(true)
    expect(codex.sections.some(s => s.links?.some(l => l.to === '/docs/ohlao-assistant'))).toBe(!isSubsite)
    const agent = pages.find(p => p.id === 'agent-setup')!
    expect(agent.sections[0].links).toContainEqual(expect.objectContaining({ to: '/docs/codex' }))
    expect(agent.sections.find(s => s.id === 'desktop-matrix')?.table?.rows.find(r => r[0] === 'Codex')?.[2]).toBe(`${base}/v1`)
  })
  it.each([false, true])('keeps phone setup in one guide and the tool index link-only (subsite: %s)', isSubsite => {
    const base = isSubsite ? 'https://tenant.invalid' : 'https://gateway.invalid'
    const pages = buildDocs(base, { isSubsite })
    const agent = pages.find(p => p.id === 'agent-setup')!
    const mobile = pages.find(p => p.id === 'mobile-clients')!
    const index = pages.find(p => p.id === 'client-tools')!
    expect(docSearchText(agent)).not.toMatch(/手机|chatbox|kelivo|\/config|模型提供商/)
    expect(agent.sections.filter(s => s.table)).toHaveLength(1)
    expect(mobile.sections.filter(s => s.steps)).toHaveLength(1)
    expect(mobile.sections.find(s => s.id === 'steps')?.steps).toHaveLength(3)
    const addresses = mobile.sections.find(s => s.id === 'overview')!.table!.rows
    expect(addresses.find(row => row[0] === 'Gemini 原生')?.[1]).toBe(`${base}/v1beta`)
    expect(docSearchText(mobile)).toContain('chatbox')
    expect(index.sections.every(s => s.links?.length && !s.table && !s.steps && !s.code)).toBe(true)
    const urls = index.sections.flatMap(s => s.links!.map(l => l.to))
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls).toContain('/docs/mobile-clients')
    expect(urls).toContain('/docs/agent-setup')
    expect(urls.includes('/docs/ohlao-assistant')).toBe(!isSubsite)
    for (const doc of pages) for (const section of doc.sections) for (const link of section.links || []) {
      const url = new URL(link.to, base)
      const slug = url.pathname.startsWith('/docs/') ? url.pathname.slice('/docs/'.length) : url.pathname === '/docs' ? url.searchParams.get('page') : null
      if (!slug) continue
      const target = pages.find(p => p.id === slug)
      expect(target, link.to).toBeDefined()
      if (url.hash) expect(target!.sections.some(s => '#' + s.id === url.hash), link.to).toBe(true)
    }
  })
  it('includes OHLAO assistant guide & download on main site and hides them on subsites', () => {
    const mainPages = buildDocs('https://gateway.invalid')
    const assistant = mainPages.find(p => p.id === 'ohlao-assistant')
    expect(assistant).toBeDefined()
    const dls = assistant?.sections[0].downloads || []
    expect(dls.some(d => d.href === 'https://craft.ohlaoai.com/media/releases/assistant/OHLAO-Assistant-v3.0.0-win-x64.zip')).toBe(true)
    expect(dls.some(d => d.href === 'https://craft.ohlaoai.com/media/releases/assistant/OHLAO-Assistant-v3.0.0-mac-arm64.zip')).toBe(true)
    expect(dls.some(d => d.href === 'https://craft.ohlaoai.com/media/releases/assistant/OHLAO-Assistant-v3.0.0-mac-x64.zip')).toBe(true)
    expect(docSearchText(assistant!)).toContain('magpie://import')
    expect(docSearchText(assistant!)).toContain('ctrl+k')

    const subsitePages = buildDocs('https://subsite.invalid', { isSubsite: true })
    expect(subsitePages.some(p => p.id === 'ohlao-assistant')).toBe(false)
    expect(subsitePages.some(p => p.id === 'membership')).toBe(false)
    expect(subsitePages.some(p => p.id === 'points-guide')).toBe(false)
    expect(subsitePages.some(p => p.id === 'affiliate-guide')).toBe(false)
    const serializedSubsiteDocs = JSON.stringify(subsitePages)
    expect(serializedSubsiteDocs).not.toContain('OHLAO-Assistant-')
    expect(serializedSubsiteDocs).not.toMatch(/OH\s*LAO/i)
  })
})
