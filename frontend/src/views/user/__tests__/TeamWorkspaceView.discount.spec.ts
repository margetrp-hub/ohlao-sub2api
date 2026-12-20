import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import enTeam from '@/i18n/locales/en/team'
import zhTeam from '@/i18n/locales/zh/team'
import TeamWorkspaceView from '../TeamWorkspaceView.vue'

const mocks = vi.hoisted(() => ({
  listMyTeams: vi.fn(),
  listMyInvitations: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  removeMember: vi.fn(),
  getTeamWorkspace: vi.fn(),
  defaultQualification: {
    self_apply_enabled: true,
    auto_approve: false,
    is_subsite_account: false,
    already_team_owner: false,
    total_recharged: 0,
    min_total_recharged: 500,
    meets_recharge: false,
    current_balance: 0,
    required_fee: 99,
    meets_balance: false,
    can_submit: false,
    latest_application: null,
  },
}))

vi.mock('@/api/teams', () => ({
  default: {
    listMyTeams: mocks.listMyTeams,
    listMyInvitations: mocks.listMyInvitations,
    acceptInvitation: mocks.acceptInvitation,
    declineInvitation: mocks.declineInvitation,
    getTeamWorkspace: mocks.getTeamWorkspace,
    getApplyQualification: vi.fn().mockResolvedValue(mocks.defaultQualification),
    submitApplication: vi.fn(),
    joinByInviteCode: vi.fn(),
    updateTeamSettings: vi.fn(),
    regenerateInviteCode: vi.fn(),
    addMember: vi.fn(),
    updateMember: vi.fn(),
    removeMember: mocks.removeMember,
    createTeamKey: vi.fn(),
    deleteTeamKey: vi.fn(),
    exportUsageCSV: vi.fn(),
  },
  listMyTeams: mocks.listMyTeams,
  listMyInvitations: mocks.listMyInvitations,
  acceptInvitation: mocks.acceptInvitation,
  declineInvitation: mocks.declineInvitation,
  getTeamWorkspace: mocks.getTeamWorkspace,
  getApplyQualification: vi.fn().mockResolvedValue(mocks.defaultQualification),
  submitApplication: vi.fn(),
  joinByInviteCode: vi.fn(),
  updateTeamSettings: vi.fn(),
  regenerateInviteCode: vi.fn(),
  addMember: vi.fn(),
  updateMember: vi.fn(),
  removeMember: mocks.removeMember,
  createTeamKey: vi.fn(),
  deleteTeamKey: vi.fn(),
  exportUsageCSV: vi.fn(),
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
  useAuthStore: () => ({ user: { id: 1 } }),
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: vi.fn() }),
}))

function setupWorkspaceMock(overrides?: { role?: 'owner' | 'admin' | 'member'; inviteCode?: string }) {
  mocks.listMyInvitations.mockResolvedValue([])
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
      invite_code: overrides?.inviteCode ?? 'TM-1234',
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
      user_id: overrides?.role === 'member' ? 2 : 1,
      email: 'a@example.com',
      username: 'a',
      role: overrides?.role ?? 'owner',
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
    members: [
      { id: 1, team_id: 10, user_id: 1, email: 'owner@acme.io', username: 'owner', role: 'owner', status: 'active', daily_quota: 0, monthly_quota: 0, note: '', today_used: 0, month_used: 0, key_count: 0, joined_at: '', updated_at: '' },
      { id: 2, team_id: 10, user_id: 2, email: 'invited@acme.io', username: 'inv', role: 'member', status: 'invited', daily_quota: 10, monthly_quota: 100, note: '', today_used: 0, month_used: 0, key_count: 0, joined_at: '', updated_at: '' },
    ],
    keys: [
      { id: 50, team_id: 10, member_user_id: 1, member_email: 'owner@acme.io', api_key_id: 99, key_name: 'Dev Key', masked_key: 'sk-1234...5678', status: 'active', quota: 0, quota_used: 0, rate_limit_1d: 0, usage_1d: 0, created_at: '' },
    ],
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

  it('shows pending invitations banner when user has no teams and handles accept/decline', async () => {
    mocks.listMyTeams.mockResolvedValue([])
    mocks.listMyInvitations.mockResolvedValue([
      { team_id: 88, team_name: 'Beta AI', role: 'member', daily_quota: 20, monthly_quota: 0, invited_at: '' },
    ])
    mocks.acceptInvitation.mockResolvedValue({ id: 88, name: 'Beta AI', status: 'active' })
    mocks.declineInvitation.mockResolvedValue(undefined)
    const i18n = createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false, messages: { zh: zhTeam } })
    const wrapper = mount(TeamWorkspaceView, {
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlAccountPage: { template: '<div><slot name="actions" /><slot /></div>' },
          ConfirmDialog: true,
        },
      },
    })
    await flushPromises()
    expect(wrapper.find('[data-testid="pending-invitations-banner"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Beta AI')
    await wrapper.get('[data-testid="decline-invitation-88"]').trigger('click')
    await flushPromises()
    expect(mocks.declineInvitation).toHaveBeenCalledWith(88)
    wrapper.unmount()
  })

  it('hides invite code card and shows voluntary leave button for regular member', async () => {
    setupWorkspaceMock({ role: 'member', inviteCode: '' })
    mocks.removeMember.mockResolvedValue(undefined)
    const i18n = createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false, messages: { zh: zhTeam } })
    const wrapper = mount(TeamWorkspaceView, {
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlAccountPage: { template: '<div><slot name="actions" /><slot /></div>' },
          ConfirmDialog: {
            props: ['show'],
            emits: ['confirm', 'cancel'],
            template: '<div v-if="show"><button data-testid="confirm-leave" @click="$emit(\'confirm\')">confirm</button></div>',
          },
        },
      },
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('团队邀请码')
    const leaveBtn = wrapper.get('[data-testid="leave-team-btn"]')
    await leaveBtn.trigger('click')
    await wrapper.get('[data-testid="confirm-leave"]').trigger('click')
    await flushPromises()
    expect(mocks.removeMember).toHaveBeenCalledWith(10, 2)
    wrapper.unmount()
  })

  it('filters key issuance selector to active members only and localizes key status', async () => {
    setupWorkspaceMock({ role: 'owner', inviteCode: 'TM-1234' })
    const i18n = createI18n({ legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false, messages: { zh: zhTeam } })
    const wrapper = mount(TeamWorkspaceView, {
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
          PearlAccountPage: { template: '<div><slot name="actions" /><slot /></div>' },
          ConfirmDialog: true,
        },
      },
    })
    await flushPromises()
    const keysTab = wrapper.findAll('button').find((b) => b.text() === '团队 API Key')!
    await keysTab.trigger('click')
    await flushPromises()
    const options = wrapper.findAll('select option').map((o) => o.text())
    expect(options.some((t) => t.includes('owner@acme.io'))).toBe(true)
    expect(options.some((t) => t.includes('invited@acme.io'))).toBe(false)
    expect(wrapper.find('tbody').text()).toContain('正常')
    expect(wrapper.find('tbody').text()).not.toContain('active')
    wrapper.unmount()
  })
})
