import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PearlAuthField from '../PearlAuthField.vue'
import PearlAuthButton from '../PearlAuthButton.vue'
import PearlAuthAgreement from '../PearlAuthAgreement.vue'
import PearlTotpDialog from '../PearlTotpDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } })
}))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))

const mounted: ReturnType<typeof mount>[] = []
afterEach(() => mounted.splice(0).forEach(wrapper => wrapper.unmount()))

describe('Pearl authentication controls', () => {
  it('associates visible field labels, hints and errors with the real input', async () => {
    const wrapper = mount(PearlAuthField, { props: {
      id: 'email', label: 'Email address', modelValue: 'person@example.com',
      type: 'email', hint: 'Use your account email', error: 'Email is not valid'
    } })
    mounted.push(wrapper)
    const input = wrapper.get('input')
    expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'))
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.attributes('aria-describedby')).toBe('email-error email-hint')
    expect(wrapper.get('#email-error').attributes('role')).toBe('alert')
    expect((input.element as HTMLInputElement).value).toBe('person@example.com')
    await input.setValue('corrected@example.com')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['corrected@example.com'])
    await wrapper.setProps({ error: '' })
    expect(input.attributes('aria-invalid')).toBeUndefined()
    expect(input.attributes('aria-describedby')).toBe('email-hint')
  })

  it('makes password visibility a named non-submit control that respects disabled state', async () => {
    const wrapper = mount(PearlAuthField, { props: { id: 'password', label: 'Password', password: true, visible: false, modelValue: 'private' } })
    mounted.push(wrapper)
    const toggle = wrapper.get('button')
    expect(toggle.attributes('type')).toBe('button')
    expect(toggle.attributes('aria-label')).toBe('Show password')
    expect(toggle.attributes('aria-controls')).toBe('password')
    await toggle.trigger('click')
    expect(wrapper.emitted('update:visible')).toEqual([[true]])
    await wrapper.setProps({ visible: true })
    expect(wrapper.get('input').attributes('type')).toBe('text')
    expect(toggle.attributes('aria-label')).toBe('Hide password')
    await wrapper.setProps({ disabled: true })
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(wrapper.get('input').attributes('disabled')).toBeDefined()
  })

  it('disables repeated submissions while retaining a readable loading label', () => {
    const wrapper = mount(PearlAuthButton, { props: { type: 'submit', loading: true }, slots: { default: 'Signing in' } })
    mounted.push(wrapper)
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button').attributes('aria-busy')).toBe('true')
    expect(wrapper.text()).toBe('Signing in')
  })

  it('requires explicit agreement and keeps each legal document reachable', async () => {
    const wrapper = mount(PearlAuthAgreement, {
      props: { accepted: false, mode: 'checkbox', visible: false, documents: [{ id: 'terms', title: 'Terms', content_md: 'Terms body' }] },
      global: { stubs: { RouterLink: { props: ['to'], template: '<a :data-route="to.name" :data-document="to.params.documentId"><slot /></a>' } } }
    })
    mounted.push(wrapper)
    const checkbox = wrapper.get('input[type="checkbox"]')
    expect(checkbox.attributes('aria-label')).toBe('legal.loginAgreementPrompt.checkboxPrefix')
    expect(wrapper.get('a').attributes('data-document')).toBe('terms')
    expect(wrapper.get('a').attributes('target')).toBe('_blank')
    expect(wrapper.get('a').attributes('rel')).toBe('noopener noreferrer')
    await checkbox.setValue(true)
    expect(wrapper.emitted('accept')).toHaveLength(1)
    await checkbox.setValue(false)
    expect(wrapper.emitted('reject')).toHaveLength(1)
  })

  it('supports OTP paste, verification lock, an inline failure, and a fresh retry', async () => {
    const wrapper = mount(PearlTotpDialog, {
      attachTo: document.body,
      props: { tempToken: 'temporary', userEmailMasked: 'p***@example.com' },
      global: { stubs: { DialogPortal: { template: '<div><slot /></div>' } } }
    })
    mounted.push(wrapper)
    await nextTick()
    const digits = wrapper.findAll('input[autocomplete="off"]')
    expect(digits).toHaveLength(6)
    expect(digits.map(input => input.attributes('aria-label'))).toEqual(Array.from({ length: 6 }, (_, index) => `Verification code digit ${index + 1}`))
    await digits[0].trigger('paste', { clipboardData: { getData: () => '12 34 56' } })
    await nextTick()
    expect(wrapper.emitted('verify')).toEqual([['123456']])
    wrapper.vm.setVerifying(true)
    await nextTick()
    expect(digits.every(input => input.attributes('disabled') !== undefined)).toBe(true)
    wrapper.vm.setError('This code expired')
    wrapper.vm.setVerifying(false)
    await nextTick()
    expect(wrapper.get('#pearl-otp-error').text()).toContain('This code expired')
    expect(digits.every(input => (input.element as HTMLInputElement).value === '')).toBe(true)
    await digits[0].trigger('paste', { clipboardData: { getData: () => '654321' } })
    await nextTick()
    expect(wrapper.emitted('verify')?.at(-1)).toEqual(['654321'])
  })
})
