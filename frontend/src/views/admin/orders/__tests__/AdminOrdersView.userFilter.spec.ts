import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AdminOrdersView from '../AdminOrdersView.vue'

const { getOrders, route, replace, showError, showSuccess } = vi.hoisted(() => ({
  getOrders: vi.fn(),
  route: { path: '/admin/orders', query: { user_id: '42' } as Record<string, unknown> },
  replace: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace }),
}))

vi.mock('@/api/admin/payment', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/admin/payment')>()
  return {
    ...actual,
    adminPaymentAPI: { ...actual.adminPaymentAPI, getOrders },
    default: { ...actual.default, getOrders },
  }
})

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showError, showSuccess }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string, params?: { id?: number }) => params?.id ? `${key}:${params.id}` : key }),
  }
})

const mountOrdersView = () => mount(AdminOrdersView, {
  global: {
    stubs: {
      AppLayout: { template: '<div><slot /></div>' },
      TablePageLayout: { template: '<div><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></div>' },
      Select: true,
      Icon: true,
      OrderTable: true,
      Pagination: true,
      BaseDialog: true,
      AdminRefundDialog: true,
      OrderStatusBadge: true,
    },
  },
})

describe('AdminOrdersView user filter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.query = { user_id: '42' }
    getOrders.mockResolvedValue({ data: { items: [], total: 0 } })
  })

  it('loads orders for the requested user and clears the user filter', async () => {
    const wrapper = mountOrdersView()
    await flushPromises()

    expect(getOrders).toHaveBeenCalledWith(expect.objectContaining({ user_id: 42 }), expect.anything())
    expect(wrapper.text()).toContain('payment.admin.filteringByUser:42')

    const clearButton = wrapper.findAll('button').find((button) => button.text() === 'common.clear')
    expect(clearButton).toBeDefined()
    await clearButton!.trigger('click')
    await flushPromises()

    expect(replace).toHaveBeenCalledWith({ path: '/admin/orders', query: {} })
    expect(getOrders).toHaveBeenLastCalledWith(expect.objectContaining({ user_id: undefined }), expect.anything())
    expect(wrapper.text()).not.toContain('payment.admin.filteringByUser:42')
    wrapper.unmount()
  })
})
