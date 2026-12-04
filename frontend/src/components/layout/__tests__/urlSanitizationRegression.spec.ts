import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PaymentQRCodeView from '@/views/user/PaymentQRCodeView.vue'

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { order_id: '12' } }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() }),
}))

vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({ currentOrder: null, clearCurrentOrder: vi.fn(), pollOrderStatus: vi.fn() }),
}))

vi.mock('@/api/payment', () => ({
  paymentAPI: {
    getOrder: vi.fn().mockResolvedValue({
      data: {
        id: 12,
        status: 'pending',
        payment_type: 'alipay',
        pay_url: 'javascript:alert(1)',
        qr_code: '',
        expires_at: '2099-01-01T00:00:00.000Z',
      },
    }),
  },
}))

const dir = dirname(fileURLToPath(import.meta.url))
const readView = (rel: string) => readFileSync(resolve(dir, '../../..', rel), 'utf8')

describe('URL sanitization and query encoding regressions', () => {
  it('blocks unsafe payUrl schemes in PaymentQRCodeView', async () => {
    const wrapper = mount(PaymentQRCodeView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlPaymentPage: { template: '<div><slot name="actions" /><slot /></div>' },
          PearlPaymentState: true,
        },
      },
    })
    await flushPromises()
    expect(wrapper.find('a').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    'views/admin/SettingsView.vue',
    'views/auth/DingTalkCallbackView.vue',
    'views/auth/LinuxDoCallbackView.vue',
    'views/auth/OidcCallbackView.vue',
    'views/auth/WechatCallbackView.vue',
  ])('imports and applies sanitizeUrl in %s', (rel) => {
    const source = readView(rel)
    expect(source).toMatch(/import\s*\{\s*sanitizeUrl\s*\}\s*from\s*['"]@\/utils\/url['"]/)
    if (rel === 'views/admin/SettingsView.vue') {
      expect(source).toContain('sanitizeUrl(r.url)')
      expect(source).toContain('rel="noopener noreferrer"')
    } else {
      expect(source).toContain('sanitizeUrl(completion.suggested_avatar_url')
    }
  })

  it('encodes order_id via URLSearchParams in StripePopupView', () => {
    const source = readView('views/user/StripePopupView.vue')
    expect(source).toContain("resultUrl.searchParams.set('order_id'")
    expect(source).not.toContain("'/payment/result?order_id=' + orderId")
  })
})
