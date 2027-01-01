import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhTickets from '@/i18n/locales/zh/tickets'
import TicketsView from '../TicketsView.vue'

const { listMock, getMock, updateMock, showSuccessMock, showErrorMock, showUndoToastMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  getMock: vi.fn(),
  updateMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
  showUndoToastMock: vi.fn(),
}))

vi.mock('@/api/admin/tickets', () => ({
  default: {
    list: listMock,
    get: getMock,
    reply: vi.fn(),
    updateStatusOrPriority: updateMock,
    updateInvoiceFee: vi.fn(),
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: showSuccessMock,
    showError: showErrorMock,
    showUndoToast: showUndoToastMock,
  }),
}))

const i18n = createI18n({
  legacy: false,
  locale: 'zh',
  messages: { zh: zhTickets },
})

function makeTicket(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    ticket_no: `TK20261221-000${id}`,
    user_id: id,
    user_email: `user${id}@test.com`,
    handler_scope: 'admin',
    category: 'other',
    priority: 'normal',
    status: 'open',
    subject: `Ticket ${id}`,
    last_reply_role: 'user',
    user_unread: false,
    staff_unread: false,
    created_at: '2026-12-21T00:00:00Z',
    updated_at: '2026-12-21T00:00:00Z',
    messages: [],
    ...overrides,
  }
}

function mountView() {
  return mount(TicketsView, {
    global: {
      plugins: [i18n],
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        TablePageLayout: {
          template: '<div><slot name="actions" /><slot name="summary" /><slot name="filters" /><slot name="table" /></div>',
        },
        Toggle: { template: '<input type="checkbox" />' },
        TicketAttachmentImage: { template: '<div />' },
        TicketInvoiceCard: { template: '<div />' },
        TicketScreenshotUploader: { template: '<div />' },
        RouterLink: { template: '<a><slot /></a>' },
      },
    },
  })
}

describe('Admin TicketsView history tab separation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const openTicket = makeTicket(1, { status: 'open', subject: '待处理工单' })
    const closedTicket = makeTicket(2, { status: 'closed', subject: '历史已关工单' })
    listMock.mockImplementation(async (params?: { scope?: string }) => {
      if (params?.scope === 'history') {
        return {
          items: [closedTicket],
          summary: { total: 1, open: 0, in_progress: 0, waiting_user: 0, resolved: 0, closed: 1, unread: 0 },
          total: 1,
          page: 1,
          page_size: 20,
          pages: 1,
        }
      }
      return {
        items: [openTicket],
        summary: { total: 1, open: 1, in_progress: 0, waiting_user: 0, resolved: 0, closed: 1, unread: 0 },
        total: 1,
        page: 1,
        page_size: 20,
        pages: 1,
      }
    })
    getMock.mockImplementation(async (id: number) => (id === 2 ? closedTicket : openTicket))
  })

  it('defaults to active queue, excludes closed option from active status select, and routes closed tickets to history tab', async () => {
    const wrapper = mountView()
    await flushPromises()

    expect(listMock).toHaveBeenCalledWith(expect.objectContaining({ scope: 'active' }))

    const scopeTabs = wrapper.get('[data-testid="admin-tickets-scope-tabs"]')
    expect(scopeTabs.text()).toContain('进行中工单')
    expect(scopeTabs.text()).toContain('待平台处理')
    expect(scopeTabs.text()).toContain('分站处理中')
    expect(scopeTabs.text()).toContain('历史工单')

    // Active status select omits closed
    const statusSelect = wrapper.get('[data-testid="admin-tickets-status-select"]')
    const optionValues = statusSelect.findAll('option').map((opt) => opt.attributes('value'))
    expect(optionValues).not.toContain('closed')

    // Switch to platform queue
    await scopeTabs.get('button[role="tab"][id$="-trigger-admin"]').trigger('mousedown', { button: 0 })
    await flushPromises()
    expect(listMock).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'admin' }))

    // Switch to history tab: clears status/unread, hides status select, selects historical ticket
    await scopeTabs.get('button[role="tab"][id$="-trigger-history"]').trigger('mousedown', { button: 0 })
    await flushPromises()
    expect(listMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'history', status: undefined, unread: undefined }),
    )
    expect(wrapper.find('[data-testid="admin-tickets-status-select"]').exists()).toBe(false)
    expect(getMock).toHaveBeenLastCalledWith(2)

    // Compact summary pills live inline inside the filter toolbar (no separate oversized summary strip)
    const summaryPills = wrapper.get('[data-testid="admin-tickets-summary-pills"]')
    expect(summaryPills.text()).toContain('工单总数')
    expect(summaryPills.text()).toContain('待处理')
    expect(summaryPills.text()).toContain('未读消息')

    // Clicking unread summary pill while on history returns to active scope
    await wrapper.get('[data-testid="admin-tickets-filter-unread"]').trigger('click')
    await flushPromises()
    expect(listMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'active', unread: true }),
    )
  })

  it('offers an undo toast on one-click ticket close and restores prior status on undo', async () => {
    updateMock.mockResolvedValue({})
    const wrapper = mountView()
    await flushPromises()

    const closeBtn = wrapper
      .findAll('button')
      .find((btn) => btn.text().includes(zhTickets.tickets.admin.closeTicketNow))
    expect(closeBtn).toBeDefined()

    await closeBtn!.trigger('click')
    await flushPromises()

    expect(updateMock).toHaveBeenCalledWith(1, { status: 'closed' })
    expect(showUndoToastMock).toHaveBeenCalledTimes(1)
    const undoOpts = showUndoToastMock.mock.calls[0][0]
    expect(typeof undoOpts.onUndo).toBe('function')

    await undoOpts.onUndo()
    await flushPromises()

    expect(updateMock).toHaveBeenLastCalledWith(1, { status: 'open' })
    expect(showSuccessMock).toHaveBeenCalled()
  })

  it('defines pearl-split-desk and pearl-account-surface in globally imported workspace-pages.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/ui/pearl/workspace-pages.css'), 'utf8')
    expect(css).toContain('.pearl-split-desk{display:grid;grid-template-columns:')
    expect(css).toContain('.pearl-account-surface{')
  })
})
