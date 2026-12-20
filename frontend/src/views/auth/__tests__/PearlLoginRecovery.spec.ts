import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from '../LoginView.vue'
import ResetPasswordView from '../ResetPasswordView.vue'
import RegisterView from '../RegisterView.vue'
import ForgotPasswordView from '../ForgotPasswordView.vue'

const state = vi.hoisted(() => ({
  settings: vi.fn(), login: vi.fn(), register: vi.fn(), forgotPassword: vi.fn(), passkey: vi.fn(), login2FA: vi.fn(), resetPassword: vi.fn(),
  push: vi.fn(), showError: vi.fn(), setVerifying: vi.fn(), setTotpError: vi.fn(),
  route: { path: '/login', fullPath: '/login', query: { redirect: '/usage?period=24h' } as Record<string, string> }
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: state.push, currentRoute: { value: state.route } }),
  useRoute: () => state.route
}))
vi.mock('vue-i18n', () => ({
  createI18n: () => ({ global: { t: (key: string) => key } }),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } })
}))
vi.mock('@/stores', () => ({
  useAuthStore: () => ({ login: state.login, register: state.register, loginWithPasskey: state.passkey, login2FA: state.login2FA }),
  useAppStore: () => ({ fetchPublicSettings: state.settings, showError: state.showError, showSuccess: vi.fn(), showWarning: vi.fn() })
}))
vi.mock('@/api/auth', async () => {
  const actual = await vi.importActual<typeof import('@/api/auth')>('@/api/auth')
  return {
    ...actual, getPublicSettings: state.settings,
    isTotp2FARequired: (response: { requires_2fa?: boolean }) => response.requires_2fa === true,
    isWeChatWebOAuthEnabled: () => false, resetPassword: state.resetPassword, forgotPassword: state.forgotPassword
  }
})
const totpStub = defineComponent({
  emits: ['verify', 'cancel'],
  setup(_, { expose }) {
    expose({ setVerifying: state.setVerifying, setError: state.setTotpError })
  },
  template: '<section data-testid="totp-step"><button type="button" @click="$emit(\'verify\', \'123456\')">Verify code</button><button type="button" @click="$emit(\'cancel\')">Cancel</button></section>'
})
const stubs = {
  AuthLayout: { template: '<div><slot /><slot name="footer" /></div>' },
  RouterLink: { template: '<a><slot /></a>' },
  TotpLoginModal: totpStub, TurnstileWidget: true,
  EmailOAuthButtons: true, LinuxDoOAuthSection: true, DingTalkOAuthSection: true,
  WechatOAuthSection: true, OidcOAuthSection: true
}
const settings = {
  registration_enabled: true, password_reset_enabled: true, backend_mode_enabled: false,
  turnstile_enabled: false, tencent_captcha_enabled: false, aliyun_captcha_enabled: false,
  passkey_enabled: true, login_agreement_enabled: false
}
const mounted: ReturnType<typeof mount>[] = []
function loginPage() {
  const wrapper = mount(LoginView, { global: { stubs } })
  mounted.push(wrapper)
  return wrapper
}
async function fillLogin(wrapper: ReturnType<typeof mount>) {
  await flushPromises()
  await wrapper.get('#email').setValue('person@example.com')
  await wrapper.get('#password').setValue('secret-123')
}
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.removeItem('sub2api_login_agreement_consent')
  state.route.query = { redirect: '/usage?period=24h' }
  state.settings.mockResolvedValue(settings)
  state.login.mockResolvedValue({})
  state.login2FA.mockResolvedValue({})
  state.passkey.mockResolvedValue({})
  state.resetPassword.mockResolvedValue({})
  state.register.mockResolvedValue({})
  state.forgotPassword.mockResolvedValue({})
  Object.defineProperty(window, 'PublicKeyCredential', { configurable: true, value: class PublicKeyCredential {} })
})
afterEach(() => mounted.splice(0).forEach(wrapper => wrapper.unmount()))

describe('Pearl auth business recovery', () => {
  for (const [name, component, action] of [
    ['register', RegisterView, state.register], ['forgot-password', ForgotPasswordView, state.forgotPassword]
  ] as const) {
    it(`${name} allows typing while configuration is pending, then retries failed settings before submitting`, async () => {
      let resolveSettings!: (value: null) => void
      state.settings.mockReturnValueOnce(new Promise(resolve => { resolveSettings = resolve }))
      const wrapper = mount(component, { global: { stubs } })
      mounted.push(wrapper)
      expect(wrapper.get('#email').attributes('disabled')).toBeUndefined()
      await wrapper.get('#email').setValue('person@example.com')
      if (name === 'register') {
        await wrapper.get('#password').setValue('secret-123')
        await wrapper.get('#confirmPassword').setValue('secret-123')
      }
      expect(wrapper.find('[data-tone="loading"]').exists()).toBe(false)
      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
      await wrapper.get('form').trigger('submit')
      expect(action).not.toHaveBeenCalled()
      resolveSettings(null)
      await flushPromises()
      expect(wrapper.get('.pearl-auth-settings-error').text()).toContain('auth.settingsLoadFailed')
      await wrapper.get('form').trigger('submit')
      expect(action).not.toHaveBeenCalled()
      await wrapper.get('.pearl-auth-retry').trigger('click')
      await flushPromises()
      expect(wrapper.find('.pearl-auth-settings-error').exists()).toBe(false)
      expect((wrapper.get('#email').element as HTMLInputElement).value).toBe('person@example.com')
      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(action).toHaveBeenCalledOnce()
      if (name === 'register') expect(state.push).toHaveBeenCalledWith('/usage?period=24h')
      else expect(wrapper.find('.pearl-auth-success').exists()).toBe(true)
    })

    it(`${name} ignores settings after the page is left`, async () => {
      let resolveSettings!: (value: typeof settings) => void
      state.settings.mockReturnValueOnce(new Promise(resolve => { resolveSettings = resolve }))
      const wrapper = mount(component, { global: { stubs } })
      wrapper.unmount()
      resolveSettings(settings)
      await flushPromises()
      expect(action).not.toHaveBeenCalled()
      expect(state.push).not.toHaveBeenCalled()
    })
  }

  it('registration remains unavailable when the recovered configuration disables it', async () => {
    state.settings.mockResolvedValueOnce({ ...settings, registration_enabled: false })
    const wrapper = mount(RegisterView, { global: { stubs } })
    mounted.push(wrapper)
    await flushPromises()
    expect(wrapper.text()).toContain('auth.registrationDisabled')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(state.register).not.toHaveBeenCalled()
  })

  it('allows preparing credentials without a loading banner while settings are pending, but cannot submit', async () => {
    let resolveSettings!: (value: typeof settings) => void
    state.settings.mockReturnValueOnce(new Promise(resolve => { resolveSettings = resolve }))
    const wrapper = loginPage()
    await wrapper.get('#email').setValue('person@example.com')
    await wrapper.get('#password').setValue('secret-123')
    expect(wrapper.find('[data-tone="loading"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('common.loading')
    expect(wrapper.get('form').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(state.login).not.toHaveBeenCalled()
    resolveSettings(settings)
    await flushPromises()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    expect((wrapper.get('#email').element as HTMLInputElement).value).toBe('person@example.com')
    expect(wrapper.find('[data-tone="loading"]').exists()).toBe(false)
  })

  it('keeps unknown settings closed and retries without discarding credentials or bypassing agreement', async () => {
    state.settings.mockResolvedValueOnce(null)
    const wrapper = loginPage()
    await fillLogin(wrapper)
    expect(wrapper.get('[role="alert"]').text()).toContain('auth.settingsLoadFailed')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(state.login).not.toHaveBeenCalled()
    state.settings.mockResolvedValueOnce({ ...settings, login_agreement_enabled: true, login_agreement_mode: 'checkbox', login_agreement_revision: 'retry-v1', login_agreement_documents: [{ id: 'terms', title: 'Terms' }] })
    await wrapper.get('.pearl-auth-retry').trigger('click')
    await flushPromises()
    expect(wrapper.find('.pearl-auth-settings-error').exists()).toBe(false)
    expect((wrapper.get('#email').element as HTMLInputElement).value).toBe('person@example.com')
    expect((wrapper.get('#password').element as HTMLInputElement).value).toBe('secret-123')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('#login-agreement-consent').setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(state.login).toHaveBeenCalledOnce()
    expect(state.push).toHaveBeenCalledWith('/usage?period=24h')
  })

  it('ignores a settings response after leaving the login page', async () => {
    let resolveSettings!: (value: typeof settings) => void
    state.settings.mockReturnValueOnce(new Promise(resolve => { resolveSettings = resolve }))
    const wrapper = loginPage()
    wrapper.unmount()
    resolveSettings(settings)
    await flushPromises()
    expect(state.login).not.toHaveBeenCalled()
    expect(state.push).not.toHaveBeenCalled()
  })

  it('exposes the password recovery route when the backend enables it', async () => {
    const wrapper = loginPage()
    await flushPromises()
    const recovery = wrapper.get('a[to="/forgot-password"]')
    expect(recovery.text()).toBe('auth.forgotPassword')
    expect(recovery.element.closest('.pearl-auth-label-row')?.querySelector('label')?.getAttribute('for')).toBe('password')
  })

  it.each([
    { password_reset_enabled: false, backend_mode_enabled: false },
    { password_reset_enabled: true, backend_mode_enabled: true }
  ])('respects the effective recovery and backend-only settings: %j', async (overrides) => {
    state.settings.mockResolvedValueOnce({ ...settings, ...overrides })
    const wrapper = loginPage()
    await flushPromises()
    expect(wrapper.find('a[to="/forgot-password"]').exists()).toBe(false)
  })

  it('shows failed login inline and succeeds on a corrected retry without losing the original destination', async () => {
    state.login.mockRejectedValueOnce(new Error('Credentials were rejected'))
    const wrapper = loginPage()
    await fillLogin(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Credentials were rejected')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    expect(state.push).not.toHaveBeenCalled()
    await wrapper.get('#password').setValue('corrected-123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(state.login).toHaveBeenLastCalledWith(expect.objectContaining({ password: 'corrected-123' }))
    expect(state.push).toHaveBeenCalledWith('/usage?period=24h')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('waits for agreement, then enables password and passkey actions only after explicit acceptance', async () => {
    state.settings.mockResolvedValueOnce({ ...settings, login_agreement_enabled: true, login_agreement_mode: 'checkbox', login_agreement_revision: '2026-11', login_agreement_documents: [{ id: 'terms', title: 'Terms' }] })
    const wrapper = loginPage()
    await flushPromises()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="passkey-login"]').attributes('disabled')).toBeDefined()
    await wrapper.get('#login-agreement-consent').setValue(true)
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('[data-testid="passkey-login"]').attributes('disabled')).toBeUndefined()
    expect(JSON.parse(localStorage.getItem('sub2api_login_agreement_consent')!).revision).toBe('2026-11')
  })

  it('keeps the 2FA challenge retryable after a rejected code and redirects only after verification', async () => {
    state.login.mockResolvedValueOnce({ requires_2fa: true, temp_token: 'pending-totp', user_email_masked: 'p***@example.com' })
    state.login2FA.mockRejectedValueOnce(new Error('Code expired'))
    const wrapper = loginPage()
    await fillLogin(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[data-testid="totp-step"]').exists()).toBe(true)
    expect(state.push).not.toHaveBeenCalled()
    await wrapper.get('[data-testid="totp-step"] button').trigger('click')
    await flushPromises()
    expect(state.login2FA).toHaveBeenCalledWith('pending-totp', '123456')
    expect(state.setTotpError).toHaveBeenCalledWith('Code expired')
    expect(wrapper.find('[data-testid="totp-step"]').exists()).toBe(true)
    await wrapper.get('[data-testid="totp-step"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="totp-step"]').exists()).toBe(false)
    expect(state.push).toHaveBeenCalledWith('/usage?period=24h')
  })

  it('shows a passkey error and releases the controls for password fallback', async () => {
    state.passkey.mockRejectedValueOnce(new Error('No passkey found'))
    const wrapper = loginPage()
    await flushPromises()
    await wrapper.get('[data-testid="passkey-login"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('No passkey found')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('#password').attributes('disabled')).toBeUndefined()
    expect(state.push).not.toHaveBeenCalled()
  })

  it('keeps invalid and expired reset links recoverable and reports a successful retry', async () => {
    state.route.query = {}
    const invalid = mount(ResetPasswordView, { global: { stubs } })
    mounted.push(invalid)
    await flushPromises()
    expect(invalid.text()).toContain('auth.requestNewResetLink')
    expect(invalid.find('form').exists()).toBe(false)

    state.route.query = { email: 'person@example.com', token: 'reset-token' }
    state.resetPassword.mockRejectedValueOnce({ response: { data: { code: 'INVALID_RESET_TOKEN' } } })
    const wrapper = mount(ResetPasswordView, { global: { stubs } })
    mounted.push(wrapper)
    await flushPromises()
    await wrapper.get('#password').setValue('new-password')
    await wrapper.get('#confirmPassword').setValue('new-password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('auth.invalidOrExpiredToken')
    expect(wrapper.get('[role="alert"]').text()).toContain('auth.requestNewResetLink')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(state.resetPassword).toHaveBeenLastCalledWith({ email: 'person@example.com', token: 'reset-token', new_password: 'new-password' })
    expect(wrapper.text()).toContain('auth.passwordResetSuccess')
    expect(wrapper.find('form').exists()).toBe(false)
  })
})
