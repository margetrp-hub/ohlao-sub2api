import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhSubsite from '@/i18n/locales/zh/subsite'
import SubsitesView from '../SubsitesView.vue'

const {
  listDistributableGroupsMock,
  batchUpdateGroupDistributionMock,
  updateGroupDistributionMock,
  showSuccessMock,
  showErrorMock,
} = vi.hoisted(() => ({
  listDistributableGroupsMock: vi.fn(),
  batchUpdateGroupDistributionMock: vi.fn(),
  updateGroupDistributionMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
}))

vi.mock('@/api/admin/subsites', () => ({
  default: {
    getConfig: vi.fn().mockResolvedValue({
      cname_target: 'edge.example.com',
      db_cname_target: '',
      env_cname_target: '',
      edge_secret_ready: true,
      awaiting_domain_count: 0,
      self_apply: { enabled: false, auto_approve: false, min_total_recharged: 100, balance_fee: 50 },
    }),
    list: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listApplications: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listAuditLogs: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    listDistributableGroups: listDistributableGroupsMock,
    updateGroupDistribution: updateGroupDistributionMock,
    batchUpdateGroupDistribution: batchUpdateGroupDistributionMock,
  },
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
  messages: { zh: { subsite: zhSubsite } },
})

const sampleGroups = [
  {
    id: 164,
    name: 'ChatGPT 蒸馏',
    description: '',
    platform: 'openai',
    status: 'active',
    rate_multiplier: 0.11,
    subsite_distributable: false,
    subsite_min_rate_multiplier: null,
    effective_base_rate: 0.11,
  },
  {
    id: 159,
    name: 'Claude Cursor',
    description: '',
    platform: 'anthropic',
    status: 'active',
    rate_multiplier: 0.31,
    subsite_distributable: true,
    subsite_min_rate_multiplier: null,
    effective_base_rate: 0.31,
  },
  {
    id: 199,
    name: 'DISABLED_SAMPLE_GROUP',
    description: '',
    platform: 'openai',
    status: 'inactive',
    rate_multiplier: 1.0,
    subsite_distributable: false,
    subsite_min_rate_multiplier: null,
    effective_base_rate: 1.0,
  },
]

function mountView() {
  return mount(SubsitesView, {
    global: {
      plugins: [i18n],
      stubs: {
        AppLayout: { template: '<div><slot /></div>' },
        TablePageLayout: { template: '<div><slot name="actions" /><slot name="filters" /><slot name="table" /><slot name="pagination" /></div>' },
        BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' },
        Toggle: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
        },
      },
    },
  })
}

describe('SubsitesView distributable groups tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listDistributableGroupsMock.mockResolvedValue(sampleGroups)
    batchUpdateGroupDistributionMock.mockImplementation(async (items: Array<{ group_id: number; subsite_distributable: boolean; subsite_min_rate_multiplier?: number | null }>) =>
      sampleGroups.slice(0, 2).map(g => {
        const hit = items.find(i => i.group_id === g.id)
        if (!hit) return g
        return {
          ...g,
          subsite_distributable: hit.subsite_distributable,
          subsite_min_rate_multiplier: hit.subsite_min_rate_multiplier ?? null,
          effective_base_rate: hit.subsite_min_rate_multiplier ?? g.rate_multiplier,
        }
      }),
    )
  })

  it('hides inactive groups and filters by platform pill', async () => {
    const wrapper = mountView()
    await flushPromises()

    const groupsTabBtn = wrapper.findAll('[role="tab"]').find(b => b.text().includes(zhSubsite.admin.tabs.groups))
    expect(groupsTabBtn).toBeTruthy()
    await groupsTabBtn!.trigger('mousedown', { button: 0 })
    await flushPromises()

    expect(wrapper.text()).toContain('ChatGPT 蒸馏')
    expect(wrapper.text()).toContain('Claude Cursor')
    expect(wrapper.text()).not.toContain('DISABLED_SAMPLE_GROUP')

    const anthropicPill = wrapper.findAll('button').find(b => b.text().includes('Anthropic · 1/1'))
    expect(anthropicPill).toBeTruthy()
    await anthropicPill!.trigger('click')

    expect(wrapper.text()).toContain('Claude Cursor')
    expect(wrapper.text()).not.toContain('ChatGPT 蒸馏')
  })

  it('supports one-click enable filtered list and batch saving dirty edits', async () => {
    const wrapper = mountView()
    await flushPromises()

    const groupsTabBtn = wrapper.findAll('[role="tab"]').find(b => b.text().includes(zhSubsite.admin.tabs.groups))
    await groupsTabBtn!.trigger('mousedown', { button: 0 })
    await flushPromises()

    const openaiPill = wrapper.findAll('button').find(b => b.text().includes('OpenAI · 0/1'))
    await openaiPill!.trigger('click')

    const enableListedBtn = wrapper.findAll('button').find(b => b.text().includes(zhSubsite.admin.groups.enableFiltered))
    await enableListedBtn!.trigger('click')
    await flushPromises()

    expect(batchUpdateGroupDistributionMock).toHaveBeenCalledTimes(1)
    expect(batchUpdateGroupDistributionMock).toHaveBeenLastCalledWith([
      { group_id: 164, subsite_distributable: true, subsite_min_rate_multiplier: null },
    ])

    const allPill = wrapper.findAll('button').find(b => b.text().includes(zhSubsite.admin.groups.allPlatforms))
    await allPill!.trigger('click')

    const rateInputs = wrapper.findAll('input[type="number"]')
    await rateInputs[0].setValue('0.25')
    await rateInputs[1].setValue('0.5')

    const saveAllBtn = wrapper.findAll('button').find(b => b.text().includes('保存全部修改 (2)'))
    expect(saveAllBtn).toBeTruthy()
    await saveAllBtn!.trigger('click')
    await flushPromises()

    expect(batchUpdateGroupDistributionMock).toHaveBeenCalledTimes(2)
    expect(batchUpdateGroupDistributionMock).toHaveBeenLastCalledWith([
      { group_id: 164, subsite_distributable: true, subsite_min_rate_multiplier: 0.25 },
      { group_id: 159, subsite_distributable: true, subsite_min_rate_multiplier: 0.5 },
    ])
  })
})
