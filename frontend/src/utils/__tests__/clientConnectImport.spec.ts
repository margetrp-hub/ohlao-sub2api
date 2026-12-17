import { describe, expect, it } from 'vitest'
import {
  buildMagpieImportDeeplink,
  buildOhlaoConnectDeeplink,
  resolveDefaultConnectApps
} from '../clientConnectImport'

describe('clientConnectImport', () => {
  it('builds ohlao://connect deeplink with normalized endpoint and platform-aware apps', () => {
    const uri = buildOhlaoConnectDeeplink({
      baseUrl: 'https://api.ohlaoai.com/v1/',
      apiKey: 'sk-test-123456',
      label: '0.12 Fast 极速组',
      platform: 'openai'
    })
    expect(uri.startsWith('ohlao://connect?')).toBe(true)
    const parsed = new URL(uri.replace(/^ohlao:\/\//, 'https://'))
    expect(parsed.searchParams.get('key')).toBe('sk-test-123456')
    expect(parsed.searchParams.get('endpoint')).toBe('https://api.ohlaoai.com')
    expect(parsed.searchParams.get('label')).toBe('0.12 Fast 极速组')
    expect(parsed.searchParams.get('apps')).toBe('codex,opencode,dsh')
  })

  it('builds magpie://import deeplink with all four protocol endpoints and avoids /v1/v1', () => {
    const uri = buildMagpieImportDeeplink({
      baseUrl: 'https://api.ohlaoai.com/v1',
      websiteUrl: 'https://ohlaoai.com/',
      apiKey: 'sk-magpie-8888',
      providerName: 'OHLAO',
      providerId: 'ohlao'
    })
    expect(uri.startsWith('magpie://import?')).toBe(true)
    const parsed = new URL(uri.replace(/^magpie:\/\//, 'https://'))
    expect(parsed.searchParams.get('name')).toBe('OHLAO')
    expect(parsed.searchParams.get('id')).toBe('ohlao')
    expect(parsed.searchParams.get('chat')).toBe('https://api.ohlaoai.com/v1')
    expect(parsed.searchParams.get('responses')).toBe('https://api.ohlaoai.com/v1')
    expect(parsed.searchParams.get('anthropic')).toBe('https://api.ohlaoai.com')
    expect(parsed.searchParams.get('gemini')).toBe('https://api.ohlaoai.com/v1beta')
    expect(parsed.searchParams.get('website')).toBe('https://ohlaoai.com')
    expect(parsed.searchParams.get('keys')).toBe('https://ohlaoai.com/keys')
    expect(parsed.searchParams.get('key')).toBe('sk-magpie-8888')
  })

  it('maps each group platform to sensible default connect apps', () => {
    expect(resolveDefaultConnectApps('anthropic')).toEqual(['claude', 'opencode', 'dsh'])
    expect(resolveDefaultConnectApps('gemini')).toEqual(['gemini', 'opencode'])
    expect(resolveDefaultConnectApps('antigravity')).toEqual(['antigravity', 'claude', 'gemini'])
    expect(resolveDefaultConnectApps(null)).toEqual(['antigravity', 'claude', 'codex'])
  })
})
