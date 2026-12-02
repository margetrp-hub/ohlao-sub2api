import { beforeEach, describe, expect, it, vi } from 'vitest'
import enAuth from '../locales/en/common'
import zhAuth from '../locales/zh/common'

const authSources = import.meta.glob([
  '../../views/auth/*.vue',
  // MCP consent is a protected workspace route and loads the full dictionary.
  '!../../views/auth/MCPOAuthAuthorizeView.vue',
  '../../ui/pearl/components/auth/*.vue',
  '../../components/auth/*OAuth*.vue',
], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('route locale loading', () => {
  it('includes static keys used by authentication forms and callbacks', () => {
    for (const messages of [enAuth, zhAuth]) {
      for (const [path, source] of Object.entries(authSources)) {
        for (const match of source.matchAll(/\bt\(\s*['"]([\w.]+)['"]/g)) {
          const value = match[1].split('.').reduce<any>((current, key) => current?.[key], messages)
          expect(typeof value, `${path}: ${match[1]}`).toBe('string')
        }
      }
    }
  })
  beforeEach(() => {
    vi.resetModules()
    localStorage.setItem('sub2api_locale', 'zh')
  })

  it('renders authentication and 2FA without loading workspace messages, then fills them before navigation', async () => {
    const { i18n, initI18n, loadLocaleMessages } = await import('../index')
    await initI18n()
    expect(i18n.global.t('auth.signIn')).toBe('登录')
    expect(i18n.global.t('auth.totp.loginTitle')).toBe('双因素认证')
    expect(i18n.global.te('legal.loginAgreementPrompt.accept')).toBe(true)
    expect(i18n.global.te('admin.accounts.title')).toBe(false)
    expect(document.documentElement.lang).toBe('zh')
    await Promise.all([loadLocaleMessages('zh'), loadLocaleMessages('zh', 'auth')])
    expect(i18n.global.te('admin.accounts.title')).toBe(true)
    expect(i18n.global.t('auth.signIn')).toBe('登录')
    expect(i18n.global.t('profile.totp.loginTitle')).toBe('双因素认证')
  })

  it('renders user workspace without admin-only bundles, then augments full dictionary on admin navigation', async () => {
    const { i18n, initI18n, setLocale } = await import('../index')
    await initI18n('user')
    expect(i18n.global.t('dashboard.title')).toBeTruthy()
    expect(i18n.global.te('admin.usage.group')).toBe(true)
    expect(i18n.global.te('admin.ops.systemLogs.timeRange')).toBe(true)
    expect(i18n.global.te('admin.accounts.title')).toBe(false)
    await initI18n('full')
    expect(i18n.global.te('admin.accounts.title')).toBe(true)
    expect(i18n.global.te('admin.settings.title')).toBe(true)
    await setLocale('en', 'user')
    expect(i18n.global.te('admin.usage.group')).toBe(true)
    expect(i18n.global.te('admin.accounts.title')).toBe(false)
    await initI18n('full')
    expect(i18n.global.te('admin.accounts.title')).toBe(true)
  })

  it('switches the auth language without requiring either full dictionary', async () => {
    const { i18n, initI18n, setLocale } = await import('../index')
    await initI18n()
    await setLocale('en', 'auth')
    expect(i18n.global.t('auth.signIn')).toBe('Sign In')
    expect(i18n.global.te('admin.accounts.title')).toBe(false)
    expect(localStorage.getItem('sub2api_locale')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    await initI18n('full')
    expect(i18n.global.te('admin.accounts.title')).toBe(true)
    await setLocale('zh')
    expect(i18n.global.te('admin.accounts.title')).toBe(true)
    expect(i18n.global.t('auth.signIn')).toBe('登录')
  })
})
