import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhTickets from '@/i18n/locales/zh/tickets'
import enTickets from '@/i18n/locales/en/tickets'
import TicketInvoiceCard from '../TicketInvoiceCard.vue'
import TicketAttachmentImage from '../TicketAttachmentImage.vue'
import TicketScreenshotUploader from '../TicketScreenshotUploader.vue'

const {
  uploadTicketScreenshotMock,
  fetchTicketAttachmentBlobMock,
  copyToClipboardMock,
  showSuccessMock,
  showErrorMock,
} = vi.hoisted(() => ({
  uploadTicketScreenshotMock: vi.fn(),
  fetchTicketAttachmentBlobMock: vi.fn(),
  copyToClipboardMock: vi.fn().mockResolvedValue(true),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
}))

vi.mock('@/api/tickets', () => ({
  uploadTicketScreenshot: uploadTicketScreenshotMock,
  fetchTicketAttachmentBlob: fetchTicketAttachmentBlobMock,
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({
    copyToClipboard: copyToClipboardMock,
  }),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: showSuccessMock,
    showError: showErrorMock,
  }),
}))

const i18n = createI18n({
  legacy: false,
  locale: 'zh',
  messages: {
    zh: zhTickets,
    en: enTickets,
  },
})

describe('TicketInvoiceCard & PDF Attachment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    uploadTicketScreenshotMock.mockResolvedValue({
      id: 99,
      uploader_user_id: 1,
      original_filename: 'invoice-voucher.pdf',
      mime_type: 'application/pdf',
      size_bytes: 2048,
      created_at: '2026-12-05T06:00:00Z',
    })
    fetchTicketAttachmentBlobMock.mockResolvedValue(
      new Blob(['%PDF-1.4\n'], { type: 'application/pdf' }),
    )
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        writable: true,
        value: vi.fn(() => 'blob:mock-pdf-url'),
      })
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf-url')
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        writable: true,
        value: vi.fn(),
      })
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    }
  })

  it('displays invoice fee breakdown, copies fee details, and emits save-fee for admin editing', async () => {
    const wrapper = mount(TicketInvoiceCard, {
      props: {
        showCopy: true,
        editableFee: true,
        invoice: {
          invoice_type: 'company_normal',
          item_name: '信息技术服务费',
          title: '星河科技有限公司',
          tax_id: '91310000MA1K12345X',
          receive_email: 'finance@xinghe.test',
          orders_amount: 100,
          fee_amount: 12.5,
          total_amount: 112.5,
          order_count: 1,
          created_at: '2026-12-05T06:00:00Z',
        },
      },
      global: {
        plugins: [i18n],
      },
    })

    expect(wrapper.text()).toContain('¥112.50')
    expect(wrapper.text()).toContain('¥100.00')
    expect(wrapper.text()).toContain('¥12.50')

    await wrapper.find('button').trigger('click')
    expect(copyToClipboardMock).toHaveBeenCalledTimes(1)
    const copiedText = copyToClipboardMock.mock.calls[0][0] as string
    expect(copiedText).toContain('¥100.00')
    expect(copiedText).toContain('¥12.50')
    expect(copiedText).toContain('¥112.50')

    const editBtn = wrapper.findAll('button').find((b) => b.text().includes('修改手续费'))
    expect(editBtn).toBeTruthy()
    await editBtn!.trigger('click')

    const feeInput = wrapper.find('input[type="number"]')
    await feeInput.setValue('18.80')
    const saveBtn = wrapper.findAll('button').find((b) => b.text() === '保存')
    await saveBtn!.trigger('click')

    expect(wrapper.emitted('save-fee')).toEqual([[18.8]])
  })

  it('renders PDF attachment card without auto-fetching image and downloads lazily on click', async () => {
    const wrapper = mount(TicketAttachmentImage, {
      props: {
        ticketId: 10,
        scope: 'admin',
        attachment: {
          id: 55,
          ticket_id: 10,
          uploader_user_id: 200,
          original_filename: 'payment-proof.pdf',
          mime_type: 'application/pdf',
          size_bytes: 20480,
          created_at: '2026-12-05T06:00:00Z',
        },
      },
      global: {
        plugins: [i18n],
      },
    })

    await flushPromises()
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('payment-proof.pdf')
    expect(wrapper.text()).toContain('20.0 KB')
    expect(fetchTicketAttachmentBlobMock).not.toHaveBeenCalled()

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)
    const downloadBtn = wrapper.find('button[title="下载 PDF"]')
    await downloadBtn.trigger('click')
    await flushPromises()
    expect(fetchTicketAttachmentBlobMock).toHaveBeenCalledWith(55, 10, 'admin')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    clickSpy.mockRestore()
  })

  it('allows uploading PDF files in TicketScreenshotUploader', async () => {
    const wrapper = mount(TicketScreenshotUploader, {
      props: {
        modelValue: [],
      },
      global: {
        plugins: [i18n],
        stubs: {
          TicketAttachmentImage: { template: '<div />' },
        },
      },
    })

    const input = wrapper.find('input[type="file"]')
    expect(input.attributes('accept')).toContain('application/pdf')

    const pdfFile = new File(['%PDF-1.4\n'], 'receipt.pdf', { type: 'application/pdf' })
    Object.defineProperty(input.element, 'files', {
      value: [pdfFile],
      configurable: true,
    })
    await input.trigger('change')
    await flushPromises()

    expect(uploadTicketScreenshotMock).toHaveBeenCalledTimes(1)
    expect(uploadTicketScreenshotMock).toHaveBeenCalledWith(pdfFile)
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toHaveLength(1)
  })
})
