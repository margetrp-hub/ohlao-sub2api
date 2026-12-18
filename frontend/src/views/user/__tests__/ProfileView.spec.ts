import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfileView from '@/views/user/ProfileView.vue'

const {
  fetchPublicSettingsMock,
  refreshUserMock,
  authState
} = vi.hoisted(() => ({
  fetchPublicSettingsMock: vi.fn(),
  refreshUserMock: vi.fn(),
  authState: {
    user: null as Record<string, unknown> | null,
    refreshUser: vi.fn()
  }
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => authState
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    fetchPublicSettings: fetchPublicSettingsMock
  })
}))

vi.mock('@/utils/format', () => ({
  formatDate: () => 'April 2026'
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string) => key
    })
  }
})

describe('ProfileView', () => {
  beforeEach(() => {
    refreshUserMock.mockReset()
    fetchPublicSettingsMock.mockReset()
    refreshUserMock.mockResolvedValue(undefined)
    authState.refreshUser = refreshUserMock
    authState.user = {
      id: 1,
      username: 'alice',
      email: 'alice@example.com',
      role: 'user',
      balance: 10,
      concurrency: 2,
      status: 'active',
      allowed_groups: null,
      balance_notify_enabled: true,
      balance_notify_threshold: null,
      balance_notify_extra_emails: [],
      created_at: '2026-04-20T00:00:00Z',
      updated_at: '2026-04-20T00:00:00Z'
    }
    fetchPublicSettingsMock.mockResolvedValue({
      contact_info: '',
      balance_low_notify_enabled: false,
      balance_low_notify_threshold: 0,
      linuxdo_oauth_enabled: true,
      wechat_oauth_enabled: true,
      wechat_oauth_open_enabled: true,
      wechat_oauth_mp_enabled: false,
      oidc_oauth_enabled: true,
      oidc_oauth_provider_name: 'OIDC'
    })
  })

  it('renders the simplified single-column profile shell without separate stat cards', async () => {
    const wrapper = mount(ProfileView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          StatCard: { template: '<div class="stat-card" />' },
          ProfileIdentityBindingsSection: true,
          ProfileInfoCard: { template: '<div data-testid="profile-info-card"><slot name="support" /><slot name="settings" /></div>' },
          ProfileBalanceNotifyCard: { template: '<div data-testid="profile-balance-notify-card" />' },
          ProfilePasswordForm: { template: '<div data-testid="profile-password-form" />' },
          ProfileTotpCard: { template: '<div data-testid="profile-totp-card" />' },
          ProfilePasskeyCard: { template: '<div data-testid="profile-passkey-card" />' },
          ProfilePersonalKeysCard: { template: '<div data-testid="profile-personal-keys-card" />' },
          PearlPointsAccount: { template: '<div data-testid="profile-points-account" />' },
          Icon: true
        }
      }
    })

    await flushPromises()

    expect(wrapper.findAll('.stat-card')).toHaveLength(0)
    expect(wrapper.get('[data-testid="profile-shell"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="profile-shell"]').html()).toContain('profile-info-card')
    expect(wrapper.get('[data-testid="profile-shell"]').html()).toContain('profile-password-form')
    expect(wrapper.get('[data-testid="profile-shell"]').html()).toContain('profile-totp-card')
  })

  it('switches visible profile panel when clicking section tabs', async () => {
    const wrapper = mount(ProfileView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          StatCard: { template: '<div class="stat-card" />' },
          ProfileIdentityBindingsSection: true,
          ProfileInfoCard: { template: '<div data-testid="profile-info-card"><slot name="support" /><slot name="settings" /></div>' },
          ProfileBalanceNotifyCard: { template: '<div data-testid="profile-balance-notify-card" />' },
          ProfilePasswordForm: { template: '<div data-testid="profile-password-form" />' },
          ProfileTotpCard: { template: '<div data-testid="profile-totp-card" />' },
          ProfilePasskeyCard: { template: '<div data-testid="profile-passkey-card" />' },
          ProfilePersonalKeysCard: { template: '<div data-testid="profile-personal-keys-card" />' },
          Icon: true
        }
      }
    })

    await flushPromises()

    const tablist = wrapper.get('[role="tablist"]')
    expect(tablist.find('#profile-tab-points').exists()).toBe(false)
    const passwordTab = tablist.get('#profile-tab-password')
    const totpTab = tablist.get('#profile-tab-totp')
    const passwordPanel = wrapper.get('#profile-password')
    const totpPanel = wrapper.get('#profile-totp')

    expect(passwordTab.attributes('aria-selected')).toBe('true')
    expect(totpTab.attributes('aria-selected')).toBe('false')
    expect(passwordPanel.attributes('style') || '').not.toContain('display: none')
    expect(totpPanel.attributes('style') || '').toContain('display: none')

    await totpTab.trigger('click')

    expect(passwordTab.attributes('aria-selected')).toBe('false')
    expect(totpTab.attributes('aria-selected')).toBe('true')
    expect(passwordPanel.attributes('style') || '').toContain('display: none')
    expect(totpPanel.attributes('style') || '').not.toContain('display: none')
    const methods = wrapper.get('#profile-bindings')
    expect(methods.attributes('style')).toContain('display: none')
    await wrapper.get('#profile-tab-bindings').trigger('click')
    expect(methods.attributes('style') || '').not.toContain('display: none')
    expect(totpPanel.attributes('style')).toContain('display: none')
    expect(window.location.hash).toBe('#profile-bindings')
  })
})
