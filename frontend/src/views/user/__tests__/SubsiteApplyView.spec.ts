import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhSubsite from '@/i18n/locales/zh/subsite'
import SubsiteApplyView from '../SubsiteApplyView.vue'

const { getStatusMock, submitAppMock, showErrorMock, showSuccessMock } = vi.hoisted(() => ({
  getStatusMock: vi.fn(),
  submitAppMock: vi.fn(),
  showErrorMock: vi.fn(),
  showSuccessMock: vi.fn(),
}))

vi.mock('@/api/subsiteApplication', () => ({
  default: {
    getApplicationStatus: getStatusMock,
    submitApplication: submitAppMock,
  },
}))

vi.mock('@/composables/useSubsiteWorkspaceAccess', () => ({
  setOwnedSubsiteAccess: vi.fn(),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    isSubsite: false,
    showError: showErrorMock,
    showSuccess: showSuccessMock,
  }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    refreshUser: vi.fn().mockResolvedValue(undefined),
  }),
}))

const i18n = createI18n({
  legacy: false,
  locale: 'zh',
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    zh: { subsite: zhSubsite },
  },
})

describe('SubsiteApplyView precheck states', () => {
  beforeEach(() => {
    getStatusMock.mockReset()
    submitAppMock.mockReset()
    showErrorMock.mockReset()
    showSuccessMock.mockReset()
  })

  it('shows team conflict notice and disables form inputs and submit button when ineligible_reason is team_conflict', async () => {
    getStatusMock.mockResolvedValue({
      config: {
        enabled: true,
        auto_approve: false,
        min_total_recharged: 500,
        balance_fee: 99,
      },
      owned_subsite: null,
      latest_application: null,
      user_total_recharged: 600,
      user_balance: 120,
      can_apply: false,
      qualification_method: 'cumulative_recharge',
      required_balance_fee: 0,
      meets_cumulative_recharge: true,
      ineligible_reason: 'team_conflict',
    })

    const wrapper = mount(SubsiteApplyView, {
      global: {
        plugins: [i18n],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlAccountPage: { template: '<div><slot /><slot name="actions" /></div>' },
          RouterLink: { template: '<a><slot /></a>' },
        },
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain(zhSubsite.apply.teamConflictBlocked)
    const input = wrapper.get('input[type="text"]')
    const textarea = wrapper.get('textarea')
    expect((input.element as HTMLInputElement).disabled).toBe(true)
    expect((textarea.element as HTMLTextAreaElement).disabled).toBe(true)

    const submitBtn = wrapper.findAll('button').find((b) => b.text().includes(zhSubsite.apply.submitBtn))
    expect(submitBtn).toBeTruthy()
    expect((submitBtn!.element as HTMLButtonElement).disabled).toBe(true)
  })
})
