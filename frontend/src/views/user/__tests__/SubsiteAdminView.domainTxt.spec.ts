import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhSubsite from '@/i18n/locales/zh/subsite'
import SubsiteAdminView from '../SubsiteAdminView.vue'

const {
  getOverviewMock,
  verifyDomainDNSMock,
  showSuccessMock,
  showWarningMock,
  showErrorMock,
  copyToClipboardMock,
} = vi.hoisted(() => ({
  getOverviewMock: vi.fn(),
  verifyDomainDNSMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showWarningMock: vi.fn(),
  showErrorMock: vi.fn(),
  copyToClipboardMock: vi.fn(),
}))

vi.mock('@/api/subsiteAdmin', () => ({
  default: {
    getOverview: getOverviewMock,
    verifyDomainDNS: verifyDomainDNSMock,
    addDomain: vi.fn(),
    checkDomainCNAME: vi.fn(),
    checkDomainHTTPS: vi.fn(),
    setPrimaryDomain: vi.fn(),
    deleteDomain: vi.fn(),
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: showSuccessMock,
    showWarning: showWarningMock,
    showError: showErrorMock,
    isSubsite: false,
    subsiteSelfApplyEnabled: true,
  }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    user: { id: 1, email: 'owner@example.com', role: 'user' },
  }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({
    copyToClipboard: copyToClipboardMock,
  }),
}))

const i18n = createI18n({
  legacy: false,
  locale: 'zh',
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    zh: {
      subsite: zhSubsite,
      tickets: {
        workspace: { tabLabel: '工单' },
        common: { cancel: '取消' },
      },
    },
  },
})

function buildOverview() {
  return {
    subsite: {
      id: 10,
      owner_user_id: 1,
      status: 'active',
      site_name: 'Partner Cloud',
      site_subtitle: '',
      logo_url: '',
      contact_url: '',
      footer_text: '',
      home_theme: 'flagship',
      home_custom_url: '',
      ticket_min_balance: 0,
      model_plaza_description: '',
      show_main_announcements: true,
      auto_approve_domains: true,
      rebate_mode: 'spread_only',
      max_markup_ratio: 5,
      commission_freeze_days: 7,
      daily_transfer_limit: 500,
      discount_rate: 1,
      admin_note: '',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    wallet: {
      subsite_id: 10,
      frozen_commission: 0,
      available_commission: 12.5,
      total_earned: 12.5,
      total_withdrawn: 0,
      debt_balance: 0,
      updated_at: '2026-12-01T00:00:00Z',
    },
    domains: [
      {
        id: 101,
        subsite_id: 10,
        domain: 'pending.partner.com',
        verify_token: 'tok-abc-123',
        dns_verified_at: null,
        cert_status: 'pending',
        is_primary: false,
        status: 'pending_dns',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 102,
        subsite_id: 10,
        domain: 'active.partner.com',
        verify_token: 'tok-active-999',
        dns_verified_at: '2026-12-01T01:00:00Z',
        cert_status: 'issued',
        is_primary: true,
        status: 'active',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T01:00:00Z',
      },
    ],
    cname_target: 'edge.example.com',
    user_count: 3,
    active_domains: 1,
  }
}

async function mountAndOpenDomainsTab() {
  const wrapper = mount(SubsiteAdminView, {
    global: {
      plugins: [i18n],
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        PearlAccountPage: { template: '<div><slot name="actions" /><slot /></div>' },
        BaseDialog: { template: '<div v-if="show"><slot /><slot name="footer" /></div>', props: ['show'] },
        Toggle: true,
        TicketAttachmentImage: true,
        TicketScreenshotUploader: true,
        RouterLink: true,
      },
    },
  })
  await flushPromises()
  const domainsTabBtn = wrapper
    .findAll('div[role="tablist"] button')
    .find((btn) => btn.text().includes(zhSubsite.workspace.tabs.domains))
  expect(domainsTabBtn).toBeDefined()
  await domainsTabBtn!.trigger('click')
  await flushPromises()
  return wrapper
}

describe('SubsiteAdminView domain TXT ownership onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getOverviewMock.mockResolvedValue(buildOverview())
    copyToClipboardMock.mockResolvedValue(true)
  })

  it('renders two-step onboarding guide, shows TXT host/value only for unverified domains, and copies them', async () => {
    const wrapper = await mountAndOpenDomainsTab()
    const text = wrapper.text()

    expect(text).toContain(zhSubsite.workspace.domains.step1Title)
    expect(text).toContain(zhSubsite.workspace.domains.step2Title)
    expect(text).toContain('edge.example.com')

    expect(text).toContain('_ohlao-verify.pending.partner.com')
    expect(text).toContain('ohlao-verify=tok-abc-123')
    expect(text).not.toContain('ohlao-verify=tok-active-999')

    await wrapper.get('[data-testid="copy-txt-host"]').trigger('click')
    expect(copyToClipboardMock).toHaveBeenCalledWith('_ohlao-verify.pending.partner.com', zhSubsite.common.copied)

    await wrapper.get('[data-testid="copy-txt-value"]').trigger('click')
    expect(copyToClipboardMock).toHaveBeenCalledWith('ohlao-verify=tok-abc-123', zhSubsite.common.copied)
  })

  it('shows specific missing TXT warning when txt_verified is false', async () => {
    verifyDomainDNSMock.mockResolvedValue({
      domain: buildOverview().domains[0],
      verified: false,
      method: '',
      txt_verified: false,
      txt_host: '_ohlao-verify.pending.partner.com',
      txt_value: 'ohlao-verify=tok-abc-123',
      routing_matched: true,
      routing_method: 'cname',
      cname_target: 'edge.example.com',
    })

    const wrapper = await mountAndOpenDomainsTab()
    const verifyBtn = wrapper
      .findAll('tbody tr')[0]
      .findAll('button')
      .find((b) => b.text().includes(zhSubsite.workspace.domains.verifyDns))
    expect(verifyBtn).toBeDefined()
    await verifyBtn!.trigger('click')
    await flushPromises()

    expect(showWarningMock).toHaveBeenCalledTimes(1)
    const msg = showWarningMock.mock.calls[0][0] as string
    expect(msg).toContain('_ohlao-verify.pending.partner.com')
    expect(msg).toContain('ohlao-verify=tok-abc-123')
    expect(showSuccessMock).not.toHaveBeenCalled()
  })

  it('shows routing pending warning when TXT passes but CNAME/A target is not matched', async () => {
    verifyDomainDNSMock.mockResolvedValue({
      domain: buildOverview().domains[0],
      verified: false,
      method: '',
      txt_verified: true,
      txt_host: '_ohlao-verify.pending.partner.com',
      txt_value: 'ohlao-verify=tok-abc-123',
      routing_matched: false,
      resolved_target: 'wrong.cdn.net',
      cname_target: 'edge.example.com',
    })

    const wrapper = await mountAndOpenDomainsTab()
    const verifyBtn = wrapper
      .findAll('tbody tr')[0]
      .findAll('button')
      .find((b) => b.text().includes(zhSubsite.workspace.domains.verifyDns))
    await verifyBtn!.trigger('click')
    await flushPromises()

    expect(showWarningMock).toHaveBeenCalledTimes(1)
    const msg = showWarningMock.mock.calls[0][0] as string
    expect(msg).toContain('edge.example.com')
    expect(msg).toContain('wrong.cdn.net')
  })

  it('shows success and refreshes overview when TXT + routing verification succeeds', async () => {
    const verifiedDomain = {
      ...buildOverview().domains[0],
      status: 'active',
      dns_verified_at: '2026-12-05T00:10:00Z',
    }
    verifyDomainDNSMock.mockResolvedValue({
      domain: verifiedDomain,
      verified: true,
      method: 'txt+cname',
      txt_verified: true,
      routing_matched: true,
      routing_method: 'cname',
    })

    const wrapper = await mountAndOpenDomainsTab()
    const verifyBtn = wrapper
      .findAll('tbody tr')[0]
      .findAll('button')
      .find((b) => b.text().includes(zhSubsite.workspace.domains.verifyDns))
    await verifyBtn!.trigger('click')
    await flushPromises()

    expect(showSuccessMock).toHaveBeenCalledTimes(1)
    expect(showSuccessMock.mock.calls[0][0]).toContain('txt+cname')
    expect(getOverviewMock).toHaveBeenCalledTimes(2)
  })
})
