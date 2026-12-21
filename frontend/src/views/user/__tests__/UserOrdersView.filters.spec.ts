import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import UserOrdersView from '../UserOrdersView.vue'
import Select from '@/components/common/Select.vue'
import Pagination from '@/components/common/Pagination.vue'
import PearlSubscriptionQuota from '@/ui/pearl/components/account/PearlSubscriptionQuota.vue'
import type { PaymentOrder } from '@/types/payment'

const api = vi.hoisted(() => ({ getMyOrders: vi.fn(), getRefundEligibleProviders: vi.fn(), cancelOrder: vi.fn(), requestRefund: vi.fn() }))
const effects = vi.hoisted(() => ({ showError: vi.fn(), showSuccess: vi.fn(), push: vi.fn() }))
vi.mock('@/api/payment', () => ({ paymentAPI: api }))
vi.mock('@/stores', () => ({ useAppStore: () => effects }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: effects.push }) }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))
const wrappers: ReturnType<typeof mount>[] = []
afterEach(async () => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  await flushPromises()
  document.body.innerHTML = ''
})

beforeEach(() => {
  vi.clearAllMocks()
  api.getMyOrders.mockResolvedValue({ data: { items: [], total: 100 } })
  api.getRefundEligibleProviders.mockResolvedValue({ data: { provider_instance_ids: [] } })
})

async function openOrders(page = 4) {
  const wrapper = mount(UserOrdersView, {
    attachTo: document.body,
    global: { stubs: {
      AppLayout: { template: '<div><slot /></div>' },
      BaseDialog: { props: ['show'], template: '<div v-if="show" role="dialog"><slot /><slot name="footer" /></div>' }, Icon: true, Pagination: true
    } }
  })
  wrappers.push(wrapper)
  await flushPromises()
  if (page !== 1) {
    wrapper.getComponent(Pagination).vm.$emit('update:page', page)
    await flushPromises()
  }
  return wrapper
}

describe('order status filtering', () => {
  it('loads the first page with the selected status', async () => {
    const wrapper = await openOrders()
    const select = wrapper.getComponent(Select)
    await select.get('button').trigger('click')
    await flushPromises()
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(option => option.textContent?.trim() === 'payment.status.pending')
    expect(option).toBeDefined()
    option!.click()
    await flushPromises()
    expect(api.getMyOrders).toHaveBeenLastCalledWith({ page: 1, page_size: 20, status: 'PENDING' })
    expect(wrapper.getComponent(Pagination).props('page')).toBe(1)
    expect(api.getMyOrders).toHaveBeenCalledTimes(3)
  })

  it('keeps the current page on manual refresh', async () => {
    const wrapper = await openOrders()
    await wrapper.get('[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(api.getMyOrders).toHaveBeenLastCalledWith({ page: 4, page_size: 20, status: undefined })
  })
})

const order: PaymentOrder = {
  id: 18, user_id: 3, amount: 10, pay_amount: 10, currency: 'CNY', fee_rate: 2,
  payment_type: 'alipay', out_trade_no: 'order-18', status: 'PENDING', order_type: 'balance',
  created_at: '2026-11-10T10:00:00Z', expires_at: '2026-11-10T10:30:00Z', refund_amount: 0,
}

describe('order history actions and amounts', () => {
  beforeEach(() => { api.getMyOrders.mockResolvedValue({ data: { items: [order], total: 1 } }) })

  it('separates equal numeric CNY payment and USD credit and exposes the real order details', async () => {
    const wrapper = await openOrders(1)
    const amount = wrapper.get('.order-amount').text()
    expect(amount).toContain('CNY')
    expect(amount).toContain('USD')
    expect(amount).toMatch(/[¥￥]10\.00/)
    expect(amount).toContain('$10.00')
    expect(amount).toContain('payment.orders.creditedAmount')
    await wrapper.get('.order-details-trigger').trigger('click')
    expect(wrapper.get('.order-detail').text()).toContain('order-18')
    expect(wrapper.get('.order-detail').text()).toContain('2%')
    await wrapper.get('.order-details-trigger').trigger('click')
    expect(wrapper.find('.order-detail').exists()).toBe(false)
  })

  it('uses the payment default currency when the historical order has no currency field', async () => {
    api.getMyOrders.mockResolvedValueOnce({ data: { items: [{ ...order, currency: undefined }], total: 1 } })
    const wrapper = await openOrders(1)
    expect(wrapper.get('.order-amount > strong').text()).toMatch(/[¥￥]10\.00/)
    expect(wrapper.get('.order-amount > strong').text()).toContain('CNY')
    expect(wrapper.get('.order-amount > span').text()).toContain('$10.00 USD')
  })

  it('opens the existing reconciliation route without creating another payment', async () => {
    const wrapper = await openOrders(1)
    await wrapper.get('.order-action:not(.order-action-cancel)').trigger('click')
    expect(effects.push).toHaveBeenCalledWith({ path: '/payment/result', query: { order_id: '18', out_trade_no: 'order-18' } })
    expect(api.cancelOrder).not.toHaveBeenCalled()
  })

  it('keeps failed cancellation open for retry and prevents duplicate submits while pending', async () => {
    let rejectCancellation!: (error: Error) => void
    api.cancelOrder.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectCancellation = reject }))
    const wrapper = await openOrders(1)
    await wrapper.get('.order-action-cancel').trigger('click')
    const dialog = wrapper.get('[role="dialog"]')
    await dialog.get('.btn-danger').trigger('click')
    expect(dialog.get('.btn-secondary').attributes('disabled')).toBeDefined()
    expect(dialog.get('.btn-danger').attributes('disabled')).toBeDefined()
    await dialog.get('.btn-danger').trigger('click')
    expect(api.cancelOrder).toHaveBeenCalledTimes(1)
    rejectCancellation(new Error('temporary failure'))
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    expect(effects.showError).toHaveBeenCalled()
    api.cancelOrder.mockResolvedValueOnce({})
    api.getMyOrders.mockResolvedValueOnce({ data: { items: [{ ...order, status: 'CANCELLED' }], total: 1 } })
    await wrapper.get('[role="dialog"] .btn-danger').trigger('click')
    await flushPromises()
    expect(api.cancelOrder).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.find('.order-action-cancel').exists()).toBe(false)
    expect(wrapper.get('.order-state').attributes('data-status')).toBe('CANCELLED')
  })

  it('retains loaded orders and a visible error when refresh fails, then clears it on retry', async () => {
    const wrapper = await openOrders(1)
    api.getMyOrders.mockRejectedValueOnce(new Error('offline'))
    await wrapper.get('[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.order-load-error').exists()).toBe(true)
    expect(wrapper.get('.order-identity').text()).toContain('order-18')
    await wrapper.get('[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.order-load-error').exists()).toBe(false)
  })

  it('displays all-time completed amount and counts from backend summary even when current page has zero completed orders', async () => {
    api.getMyOrders.mockResolvedValueOnce({
      data: {
        items: [order],
        total: 55,
        summary: {
          total_count: 55,
          completed_count: 12,
          completed_amount: 368.5,
          pending_count: 1,
          refund_count: 2,
        },
      },
    })
    const wrapper = await openOrders(1)
    const completedCard = wrapper.get('[data-testid="orders-kpi-completed"]').text()
    expect(completedCard).toContain('$368.50')
    expect(completedCard).toContain('12')
  })
})

describe('subscription quota facts', () => {
  it('distinguishes missing usage from zero and retains over-limit usage', async () => {
    const wrapper = mount(PearlSubscriptionQuota, { props: { label: 'Daily', limit: 10 } })
    wrappers.push(wrapper)
    expect(wrapper.attributes('data-tone')).toBe('unknown')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBeUndefined()
    await wrapper.setProps({ used: 0 })
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
    expect(wrapper.get('.subscription-quota-value').text()).toContain('$0.00')
    await wrapper.setProps({ used: 12.5 })
    expect(wrapper.get('header').text()).toContain('125%')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('100')
    expect(wrapper.get('.subscription-quota-value').text()).toContain('$12.50')
  })
})
