import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanApiKeyInput } from '@/api/domains/keyUsage'
import { docsDomain } from '@/api/domains/docs'
import { legalDomain } from '@/api/domains/legal'

describe('domain adapters', () => {
  beforeEach(() => {
    delete window.__APP_CONFIG__
    vi.restoreAllMocks()
  })

  it('cleanApiKeyInput strips zero-width chars, full-width ASCII, quotes, and Bearer prefix', () => {
    expect(cleanApiKeyInput('  Bearer "ｓｋ-abc\u200B123"  ')).toBe('sk-abc123')
  })

  it('docsDomain hides main-site-only pages when isSubsite is true', () => {
    const mainCatalog = docsDomain.getDocsCatalog('https://api.example.com', false)
    const subsiteCatalog = docsDomain.getDocsCatalog('https://sub.example.com', true)

    expect(mainCatalog.byId.has('quick-start')).toBe(true)
    expect(mainCatalog.byId.has('membership')).toBe(true)
    expect(subsiteCatalog.byId.has('quick-start')).toBe(true)
    expect(subsiteCatalog.byId.has('membership')).toBe(false)
    expect(subsiteCatalog.byId.has('points-guide')).toBe(false)
    expect(subsiteCatalog.byId.has('affiliate-guide')).toBe(false)
  })

  it('legalDomain resolves build-time admin-compliance Markdown for zh and en', async () => {
    const zh = await legalDomain.getLegalDocument('admin-compliance', {
      adminComplianceTitle: '合规确认',
      locale: 'zh',
    })
    const en = await legalDomain.getLegalDocument('admin-compliance', {
      adminComplianceTitle: 'Admin Compliance',
      locale: 'en',
    })
    expect(zh.loadFailed).toBe(false)
    expect(zh.document?.kind).toBe('adminCompliance')
    expect(zh.document?.contentMd.trim().length).toBeGreaterThan(20)
    expect(en.document?.contentMd.trim().length).toBeGreaterThan(20)
  })
})
