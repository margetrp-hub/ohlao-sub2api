import { afterEach, describe, expect, it, vi } from 'vitest'
import { usableKey, connectionBase, connectionFiles, checkModelCatalog } from '../connection'
import type { ApiKey } from '@/types'

afterEach(() => vi.unstubAllGlobals())
describe('connection eligibility and destinations', () => {
  const key = { group_id: 11, status: 'active', key: 'invalid-test-key', quota: 10, quota_used: 2, expires_at: null } as ApiKey
  it('does not offer another group, an expired, paused or exhausted key', () => {
    expect(usableKey(key, 11)).toBe(true)
    expect(usableKey(key, 12)).toBe(false)
    expect(usableKey({ ...key, status: 'inactive' }, 11)).toBe(false)
    expect(usableKey({ ...key, expires_at: '2020-01-01' }, 11)).toBe(false)
    expect(usableKey({ ...key, quota_used: 10 }, 11)).toBe(false)
  })
  it('normalizes version paths without losing an installation prefix', () => {
    expect(connectionBase('https://api.example.test/proxy/v1/', '')).toBe('https://api.example.test/proxy')
    expect(connectionBase('', 'http://127.0.0.1:4250')).toBe('http://127.0.0.1:4250')
  })
  it.each(['http://api.example.test', 'https://user:pass@api.example.test', 'https://api.example.test/?key=x', 'javascript:alert(1)'])('rejects unsafe destination %s', value => {
    expect(() => connectionBase(value, '')).toThrow()
  })
  it('preserves the selected model and encodes strings in client configuration', () => {
    const files = connectionFiles('codex', 'https://api.example.test', 'model"\nname', 'invalid-key')
    expect(files[0].content).toContain('model = "model\\"\\nname"')
    expect(files[0].content).toContain('base_url = "https://api.example.test/v1"')
    expect(JSON.parse(files[1].content)).toEqual({ OPENAI_API_KEY: 'invalid-key' })
    const claude = connectionFiles('claude', 'https://api.example.test', 'claude-selected', 'invalid-key')
    expect(JSON.parse(claude[0].content).env.ANTHROPIC_MODEL).toBe('claude-selected')
  })
})
describe('catalog evidence', () => {
  it('uses a non-inference endpoint without cookies or redirects and reports exact model membership', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: 'model-a' }] }) })
    vi.stubGlobal('fetch', fetcher)
    const result = await checkModelCatalog('https://api.example.test', 'invalid-key', 'model-a', new AbortController().signal)
    expect(result.listed).toBe(true)
    expect(fetcher).toHaveBeenCalledWith('https://api.example.test/v1/models', expect.objectContaining({ method: 'GET', redirect: 'error', credentials: 'omit' }))
    expect((await checkModelCatalog('https://api.example.test', 'invalid-key', 'model-b', new AbortController().signal)).listed).toBe(false)
  })
  it('does not interpret HTTP failure or an HTML/foreign response as success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: true, json: async () => ({ code: 0 }) }))
    await expect(checkModelCatalog('https://api.example.test', 'k', 'm', new AbortController().signal)).rejects.toThrow('http_401')
    await expect(checkModelCatalog('https://api.example.test', 'k', 'm', new AbortController().signal)).rejects.toThrow('invalid_catalog')
  })
})
