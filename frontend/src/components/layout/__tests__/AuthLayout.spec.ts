import { afterEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { reactive, nextTick } from 'vue'
import AuthLayout from '../AuthLayout.vue'
const route = reactive({ path: '/register' })
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
let wrapper: ReturnType<typeof shallowMount>
afterEach(() => wrapper?.unmount())
describe('unified authentication layout', () => {
  it.each([
    ['/login', 'auth.signIn'], ['/register', 'auth.createAccount'],
    ['/email-verify', 'auth.verifyYourEmail'], ['/forgot-password', 'auth.forgotPasswordTitle'],
    ['/reset-password', 'auth.resetPasswordTitle'], ['/auth/oidc/callback', 'auth.signIn'],
  ])('keeps %s accessible in the Pearl frame without a scene gate', async (path, title) => {
    route.path = path
    wrapper = shallowMount(AuthLayout, {
      slots: { default: '<form><input /></form>', footer: '<a href="/login">Back</a>' },
    })
    expect(wrapper.get('section').attributes('aria-label')).toBe(title)
    expect(wrapper.find('form input').exists()).toBe(true)
    expect(wrapper.get('footer a').text()).toBe('Back')
    await wrapper.vm.enter()
    wrapper.vm.reset()
    expect(wrapper.find('[inert]').exists()).toBe(false)
    route.path = '/forgot-password'
    await nextTick()
    expect(wrapper.get('section').attributes('aria-label')).toBe('auth.forgotPasswordTitle')
    expect(wrapper.find('.pearl-auth-shell').exists()).toBe(false)
  })
})
