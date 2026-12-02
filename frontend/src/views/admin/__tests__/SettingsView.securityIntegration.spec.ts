import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import type { StepUpController } from '@/composables/useStepUp'
import SettingsView from '../SettingsView.vue'

const mocks = vi.hoisted(() => ({
  getAdminApiKey: vi.fn(),
  regenerate: vi.fn(),
  remove: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn()
}))

vi.mock('@/api', () => ({
  adminAPI: {
    settings: {
      getSettings: vi.fn().mockImplementation(async () => ({ backend_mode_enabled: false })),
      getAdminApiKey: mocks.getAdminApiKey,
      regenerateAdminApiKey: mocks.regenerate,
      deleteAdminApiKey: mocks.remove,
      getOverloadCooldownSettings: vi.fn().mockResolvedValue({}),
      getRateLimit429CooldownSettings: vi.fn().mockResolvedValue({}),
      getPanelRateLimitSettings: vi.fn().mockResolvedValue({}),
      getStreamTimeoutSettings: vi.fn().mockResolvedValue({}),
      getRectifierSettings: vi.fn().mockResolvedValue({}),
      getBetaPolicySettings: vi.fn().mockResolvedValue({})
    },
    accounts: {
      getUpstreamBillingProbeSettings: vi.fn().mockResolvedValue({}),
      getOllamaCloudUsageSettings: vi.fn().mockResolvedValue({}),
      getOpenCodeGoUsageSettings: vi.fn().mockResolvedValue({})
    },
    groups: { getAll: vi.fn().mockResolvedValue([]) },
    payment: { getProviders: vi.fn().mockResolvedValue({ data: [] }) }
  }
}))
vi.mock('@/stores', () => ({ useAppStore: () => mocks }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ fetch: vi.fn() }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/theme/ui-theme-registry', () => ({ useUiTheme: () => ({ activeThemeId: { value: 'pearl' } }) }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } })
}))

const wrappers: ReturnType<typeof shallowMount>[] = []
async function openSecurity(legacy = false) {
  mocks.getAdminApiKey.mockResolvedValue({ exists: legacy, masked_key: legacy ? 'legacy…key' : '' })
  const wrapper = shallowMount(SettingsView, {
    global: { stubs: { AppLayout: { template: '<div><slot /></div>' }, RouterLink: true } }
  })
  wrappers.push(wrapper)
  await flushPromises()
  await wrapper.get('#settings-tab-security').trigger('click')
  await flushPromises()
  return wrapper
}
function legacyButton(wrapper: ReturnType<typeof shallowMount>, action: string) {
  const details = wrapper.get('[data-testid="legacy-admin-key"]')
  ;(details.element as HTMLDetailsElement).open = true
  const button = details.findAll('button').find(item => item.text() === `admin.settings.adminApiKey.${action}`)
  expect(button).toBeDefined()
  return button!
}
function stepUp(wrapper: ReturnType<typeof shallowMount>) {
  return wrapper.findComponent({ name: 'TotpStepUpDialog' }).props('controller') as StepUpController
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.regenerate.mockReset().mockResolvedValue({ key: 'test-rotated-key' })
  mocks.remove.mockReset().mockResolvedValue({})
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  vi.mocked(window.confirm).mockRestore()
})

describe('Pearl settings security integration', () => {
  it('keeps all nine settings tabs horizontal and preserves an unsaved draft across switches', async () => {
    const wrapper = await openSecurity()
    expect(wrapper.get('[role="tablist"]').attributes('aria-orientation')).toBe('horizontal')
    expect(wrapper.findAll('[role="tab"]').map(tab => tab.attributes('id'))).toEqual([
      'settings-tab-general', 'settings-tab-agreement', 'settings-tab-features',
      'settings-tab-security', 'settings-tab-users', 'settings-tab-gateway',
      'settings-tab-payment', 'settings-tab-email', 'settings-tab-backup'
    ])
    await wrapper.get('#settings-tab-general').trigger('click')
    const name = wrapper.get('input[placeholder="admin.settings.site.siteNamePlaceholder"]')
    await name.setValue('Unsaved configured name')
    await wrapper.get('#settings-tab-payment').trigger('click')
    expect(wrapper.get('#settings-tab-payment').attributes('aria-selected')).toBe('true')
    await wrapper.get('#settings-tab-general').trigger('click')
    expect(wrapper.get('input[placeholder="admin.settings.site.siteNamePlaceholder"]').element).toBe(name.element)
    expect((name.element as HTMLInputElement).value).toBe('Unsaved configured name')
  })

  it('supports horizontal keyboard navigation without consuming vertical page navigation', async () => {
    const wrapper = await openSecurity()
    await wrapper.get('#settings-tab-security').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('#settings-tab-users').attributes('aria-selected')).toBe('true')
    await wrapper.get('#settings-tab-users').trigger('keydown', { key: 'Home' })
    expect(wrapper.get('#settings-tab-general').attributes('tabindex')).toBe('0')
    await wrapper.get('#settings-tab-general').trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.get('#settings-tab-general').attributes('aria-selected')).toBe('true')
    await wrapper.get('#settings-tab-general').trigger('keydown', { key: 'End' })
    expect(wrapper.get('#settings-tab-backup').attributes('aria-selected')).toBe('true')
    await wrapper.get('#settings-tab-backup').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('#settings-tab-general').attributes('aria-selected')).toBe('true')
  })

  it('keeps permission keys and exact-email blocking reachable without offering legacy key creation', async () => {
    const wrapper = await openSecurity()
    expect(wrapper.findComponent({ name: 'AdminAccessKeysSettings' }).isVisible()).toBe(true)
    expect(wrapper.findComponent({ name: 'RegistrationEmailBlacklistEditor' }).isVisible()).toBe(true)
    expect(wrapper.find('[data-testid="legacy-admin-key"]').exists()).toBe(false)
    expect(wrapper.findAll('button').some(item => item.text() === 'admin.settings.adminApiKey.create')).toBe(false)
    expect(mocks.regenerate).not.toHaveBeenCalled()
  })

  it('resumes an existing legacy key rotation after step-up verification', async () => {
    mocks.regenerate.mockRejectedValueOnce({ code: 'STEP_UP_REQUIRED' })
    const wrapper = await openSecurity(true)
    await legacyButton(wrapper, 'regenerate').trigger('click')
    await flushPromises()
    expect(stepUp(wrapper).visible.value).toBe(true)
    expect(mocks.regenerate).toHaveBeenCalledTimes(1)
    stepUp(wrapper).onVerified()
    await flushPromises()
    expect(mocks.regenerate).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="legacy-admin-key"]').text()).toContain('test-rotated-key')
    expect(mocks.showError).not.toHaveBeenCalled()
  })

  it('preserves the existing key when verification is cancelled, then permits a retry', async () => {
    mocks.remove.mockRejectedValueOnce({ code: 'STEP_UP_REQUIRED' })
    const wrapper = await openSecurity(true)
    await legacyButton(wrapper, 'delete').trigger('click')
    await flushPromises()
    expect(stepUp(wrapper).visible.value).toBe(true)
    stepUp(wrapper).onCancel()
    await flushPromises()
    expect(mocks.remove).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="legacy-admin-key"]').text()).toContain('legacy…key')
    expect(mocks.showError).not.toHaveBeenCalled()
    expect(mocks.showSuccess).not.toHaveBeenCalled()
    await legacyButton(wrapper, 'delete').trigger('click')
    await flushPromises()
    expect(mocks.remove).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="legacy-admin-key"]').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'AdminAccessKeysSettings' }).isVisible()).toBe(true)
  })
})
