import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import enTeam from '@/i18n/locales/en/team'
import zhTeam from '@/i18n/locales/zh/team'
import TeamWorkspaceView from '../TeamWorkspaceView.vue'

const mocks = vi.hoisted(() => ({
  listMyTeams: vi.fn(),
  getTeamWorkspace: vi.fn(),
}))

vi.mock('@/api/teams', () => ({
  default: {
    listMyTeams: mocks.listMyTeams,
    getTeamWorkspace: mocks.getTeamWorkspace,
    getApplyQualification: vi.fn().mockResolvedValue({}),
    submitApplication: vi.fn(),
    joinByInviteCode: vi.fn(),
    updateTeamSettings: vi.fn(),
    regenerateInviteCode: vi.fn(),
    addTeamMember: vi.fn(),
    updateTeamMember: vi.fn(),
    removeTeamMember: vi.fn(),
    createTeamKey: vi.fn(),
    revokeTeamKey: vi.fn(),
    exportTeamUsageCSV: vi.fn(),
  },
  listMyTeams: mocks.listMyTeams,
  getTeamWorkspace: mocks.getTeamWorkspace,
  getApplyQualification: vi.fn().mockResolvedValue({}),
  submitApplication: vi.fn(),
  joinByInviteCode: vi.fn(),
  updateTeamSettings: vi.fn(),
  regenerateInviteCode: vi.fn(),
  addTeamMember: vi.fn(),
  updateTeamMember: vi.fn(),
  removeTeamMember: vi.fn(),
  createTeamKey: vi.fn(),
  revokeTeamKey: vi.fn(),
  exportTeamUsageCSV: vi.fn(),
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
  useAuthStore: () => ({ user: { id: 1 } }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: vi.fn() }),
}))

function setupWorkspaceMock() {
  mocks.listMyTeams.mockResolvedValue([{ id: 10, name: 'Acme', status: 'active' }])
  mocks.getTeamWorkspace.mockResolvedValue({
    team: {
      id: 10,
      name: 'Acme',
      description: '',
      owner_user_id: 1,
      owner_balance: 100,
      status: 'active',
      discount_rate: 0.85,
      max_members: 10,
      allowed_group_ids: [],
      invite_code: 'TM-1234',
      qualification_type: 'free',
      fee_amount: 0,
      today_cost: 0,
      month_cost: 0,
      created_at: '',
      updated_at: '',
    },
    my_member: {
      id: 1,
      team_id: 10,
      user_id: 1,
      email: 'a@example.com',
      username: 'a',
      role: 'owner',
      status: 'active',
      daily_quota: 0,
      monthly_quota: 0,
      note: '',
      today_used: 0,
      month_used: 0,
      key_count: 0,
      joined_at: '',
      updated_at: '',
    },
    members: [],
    keys: [],
    usage_stats: [],
    usage_period: 'month',
  })
}

describe('TeamWorkspaceView discount display', () => {
  it('renders percentage off in English instead of multiplier', async () => {
    setupWorkspaceMock()
    const i18n = createI18n({
      legacy: false,
      locale: 'en',
      missingWarn: false,
      fallbackWarn: false,
      messages: { en: enTeam },
    })
    const wrapper = mount(TeamWorkspaceView, {
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlAccountPage: { template: '<div><slot /></div>' },
          ConfirmDialog: true,
        },
      },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('15% OFF')
    expect(wrapper.text()).not.toContain('8.5x')
    wrapper.unmount()
  })

  it('keeps Chinese fold discount display', async () => {
    setupWorkspaceMock()
    const i18n = createI18n({
      legacy: false,
      locale: 'zh',
      missingWarn: false,
      fallbackWarn: false,
      messages: { zh: zhTeam },
    })
    const wrapper = mount(TeamWorkspaceView, {
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlAccountPage: { template: '<div><slot /></div>' },
          ConfirmDialog: true,
        },
      },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('8.5 折')
    wrapper.unmount()
  })
})
