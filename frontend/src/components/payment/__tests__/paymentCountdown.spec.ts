import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PaymentQRDialog from '../PaymentQRDialog.vue'
import PaymentStatusPanel from '../PaymentStatusPanel.vue'
import PaymentQRCodeView from '@/views/user/PaymentQRCodeView.vue'

const pollOrderStatus = vi.hoisted(() => vi.fn())

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/components/layout/AppLayout.vue', () => ({
  default: { template: '<div><slot /></div>' },
}))
vi.mock('@/stores/payment', () => ({
  usePaymentStore: () => ({ pollOrderStatus }),
}))
vi.mock('@/stores', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('@/api/payment', () => ({ paymentAPI: {} }))
vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn() } }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { order_id: '42', expires_at: new Date(Date.now() + 120_000).toISOString() } }),
  useRouter: () => ({ push: vi.fn() }),
}))

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-30T12:00:00Z'))
  pollOrderStatus.mockReset().mockResolvedValue(null)
})
afterEach(() => vi.useRealTimers())

async function open(kind: 'dialog' | 'panel' | 'page') {
  const props = { orderId: 42, qrCode: '', expiresAt: new Date(Date.now() + 120_000).toISOString(), paymentType: 'custom' }
  const global = { stubs: {
    Icon: true,
    AppLayout: { template: '<div><slot /></div>' },
    BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
  } }
  if (kind === 'page') return mount(PaymentQRCodeView, { global })
  if (kind === 'panel') return mount(PaymentStatusPanel, { props, global })
  const wrapper = mount(PaymentQRDialog, { props: { ...props, show: false }, global })
  await wrapper.setProps({ show: true })
  return wrapper
}

describe.each(['dialog', 'panel', 'page'] as const)('payment countdown: %s', (kind) => {
  it('catches up after timers were suspended', async () => {
    const wrapper = await open(kind)
    expect(wrapper.text()).toContain('02:00')
    vi.setSystemTime(Date.now() + 65_000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.text()).toContain('00:54')
  })

  it('handles the first overdue tick without extending the payment window', async () => {
    const wrapper = await open(kind)
    vi.setSystemTime(Date.now() + 121_000)
    await vi.advanceTimersByTimeAsync(1000)
    if (kind === 'panel') {
      // The Pearl checkout treats local expiry as a status lookup, not a settlement.
      expect(wrapper.text()).toContain('payment.result.deadlineChecking')
      expect(wrapper.text()).not.toContain('payment.qr.expired')
      expect(wrapper.find('canvas').exists()).toBe(false)
      expect(wrapper.emitted('settled')).toBeUndefined()
      expect(pollOrderStatus).toHaveBeenCalledWith(42)
      expect(vi.getTimerCount()).toBe(1)
    } else {
      expect(wrapper.text()).toContain('payment.qr.expired')
      expect(vi.getTimerCount()).toBe(0)
    }
  })

  it('still counts down normally', async () => {
    const wrapper = await open(kind)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.text()).toContain('01:59')
  })
})

describe('Pearl checkout after suspended timers', () => {
  it.each([
    ['EXPIRED', 'expired', 'payment.qr.expired'],
    ['COMPLETED', 'success', 'payment.result.success'],
  ])('continues lookup until the server confirms %s', async (status, outcome, message) => {
    const wrapper = await open('panel')
    vi.setSystemTime(Date.now() + 121_000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(wrapper.emitted('settled')).toBeUndefined()
    expect(wrapper.text()).toContain('payment.result.deadlineChecking')
    pollOrderStatus.mockResolvedValue({ id: 42, status, amount: 88, pay_amount: 88, currency: 'CNY' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(wrapper.text()).toContain(message)
    expect(wrapper.emitted('settled')).toEqual([[outcome]])
    expect(vi.getTimerCount()).toBe(0)
    const calls = pollOrderStatus.mock.calls.length
    await vi.advanceTimersByTimeAsync(6000)
    expect(pollOrderStatus).toHaveBeenCalledTimes(calls)
    expect(wrapper.emitted('settled')).toHaveLength(1)
  })
})
