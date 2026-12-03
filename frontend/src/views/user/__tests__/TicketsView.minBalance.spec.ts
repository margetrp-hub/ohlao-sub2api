import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhTickets from '@/i18n/locales/zh/tickets'
import TicketsView from '../TicketsView.vue'

const { routerPushMock, listMyTicketsMock, showSuccessMock, showErrorMock, ticketMinBalanceRef, userBalanceRef } = vi.hoisted(() => ({
  routerPushMock: vi.fn(),
  listMyTicketsMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
  ticketMinBalanceRef: { value: 20 },
  userBalanceRef: { value: -0.05 },
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    push: routerPushMock,
  }),
}))

vi.mock('@/api/tickets', () => ({
  default: {
    listMyTickets: listMyTicketsMock,
    getMyTicket: vi.fn(),
    createMyTicket: vi.fn(),
    replyMyTicket: vi.fn(),
    closeMyTicket: vi.fn(),
    uploadScreenshot: vi.fn(),
    getAttachmentBlob: vi.fn(),
    listMyInvoiceableOrders: vi.fn().mockResolvedValue({ items: [], last_profile: null, saved_profiles: [], default_item_name: '信息技术服务费' }),
    saveMyInvoiceProfile: vi.fn(),
    deleteMyInvoiceProfile: vi.fn(),
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    ticketEnabled: true,
    get ticketMinBalance() {
      return ticketMinBalanceRef.value
    },
    showSuccess: showSuccessMock,
    showError: showErrorMock,
  }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: ref({ id: 1, balance: userBalanceRef.value }).value,
    refreshUser: vi.fn().mockResolvedValue(undefined),
  }),
}))

const i18n = createI18n({
  legacy: false,
  locale: 'zh',
  messages: { zh: zhTickets },
})

function mountTicketsView() {
  return mount(TicketsView, {
    global: {
      plugins: [i18n],
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        PearlAccountPage: { template: '<div><slot name="actions" /><slot /></div>' },
        BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
        TicketAttachmentImage: { template: '<div />' },
        TicketInvoiceCard: { template: '<div />' },
        TicketScreenshotUploader: { template: '<div />' },
      },
    },
  })
}

describe('TicketsView minimum balance gate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listMyTicketsMock.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20, pages: 1 })
  })

  it('shows warning banner and disables create buttons when balance is below threshold', async () => {
    ticketMinBalanceRef.value = 20
    userBalanceRef.value = -0.05

    const wrapper = mountTicketsView()
    await flushPromises()

    const banner = wrapper.find('[data-testid="ticket-min-balance-banner"]')
    expect(banner.exists()).toBe(true)
    expect(banner.text()).toContain('$20.00')
    expect(banner.text()).toContain('-$0.05')

    const newTicketBtn = wrapper.findAll('button').find((b) => b.text().includes('提交工单'))
    const invoiceBtn = wrapper.findAll('button').find((b) => b.text().includes('申请开票'))
    expect(newTicketBtn?.attributes('disabled')).toBeDefined()
    expect(invoiceBtn?.attributes('disabled')).toBeDefined()

    await banner.find('button').trigger('click')
    expect(routerPushMock).toHaveBeenCalledWith('/purchase')
  })

  it('allows creating tickets when balance meets threshold or threshold is 0', async () => {
    ticketMinBalanceRef.value = 20
    userBalanceRef.value = 20

    const wrapperOk = mountTicketsView()
    await flushPromises()
    expect(wrapperOk.find('[data-testid="ticket-min-balance-banner"]').exists()).toBe(false)
    const btnOk = wrapperOk.findAll('button').find((b) => b.text().includes('提交工单'))
    expect(btnOk?.attributes('disabled')).toBeUndefined()

    ticketMinBalanceRef.value = 0
    userBalanceRef.value = -0.05

    const wrapperUnlimited = mountTicketsView()
    await flushPromises()
    expect(wrapperUnlimited.find('[data-testid="ticket-min-balance-banner"]').exists()).toBe(false)
    const btnUnlimited = wrapperUnlimited.findAll('button').find((b) => b.text().includes('提交工单'))
    expect(btnUnlimited?.attributes('disabled')).toBeUndefined()
  })
})
