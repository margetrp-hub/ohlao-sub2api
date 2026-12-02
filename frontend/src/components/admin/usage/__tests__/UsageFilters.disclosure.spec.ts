import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import UsageFilters from '../UsageFilters.vue'

vi.mock('@/api/admin', () => ({
  adminAPI: {
    usage: { searchUsers: vi.fn().mockResolvedValue([]), searchApiKeys: vi.fn().mockResolvedValue([]) },
    accounts: { list: vi.fn().mockResolvedValue({ items: [] }) },
    groups: { list: vi.fn().mockResolvedValue({ items: [] }) },
  },
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const SelectStub = {
  name: 'Select',
  props: ['modelValue', 'options'],
  emits: ['update:modelValue', 'change'],
  template: '<button type="button">{{ modelValue }}</button>',
}

function mountFilters(modelValue: Record<string, unknown> = {}) {
  return mount(UsageFilters, {
    props: { modelValue, exporting: false, startDate: '2026-11-09', endDate: '2026-11-10' },
    global: { stubs: { Select: SelectStub } },
  })
}

describe('usage additional filters', () => {
  it('preserves active zero/false values while closed and makes clearing and reset reachable', async () => {
    const filters = { account_id: 42, billing_type: 0, upstream_model_mismatch: false }
    const wrapper = mountFilters(filters)
    await flushPromises()
    const trigger = wrapper.get('[data-testid="usage-more-filters"]')
    const panel = wrapper.get('[data-testid="usage-advanced-filters"]')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(panel.isVisible()).toBe(false)
    expect(trigger.text()).toContain('3')

    await trigger.trigger('click')
    const billingField = wrapper.findAllComponents(SelectStub).find((select) =>
      select.props('options').some((option: { value: unknown }) => option.value === 0))!
    expect(billingField.props('modelValue')).toBe(0)
    const auditField = wrapper.findAllComponents(SelectStub).find((select) =>
      select.props('options').some((option: { value: unknown }) => option.value === false))!
    expect(auditField.props('modelValue')).toBe(false)
    await trigger.trigger('click')
    await trigger.trigger('click')
    expect(billingField.props('modelValue')).toBe(0)
    expect(auditField.props('modelValue')).toBe(false)

    auditField.vm.$emit('update:modelValue', null)
    auditField.vm.$emit('change')
    await wrapper.vm.$nextTick()
    expect(trigger.text()).toContain('2')
    expect(wrapper.emitted('change')).toHaveLength(1)
    await wrapper.get('[aria-label="Clear account filter"]').trigger('click')
    expect(trigger.text()).toContain('1')

    await wrapper.findAll('button').find((button) => button.text() === 'common.reset')!.trigger('click')
    expect(wrapper.emitted('reset')).toHaveLength(1)
    await wrapper.setProps({ modelValue: {} })
    expect(wrapper.find('.pearl-usage-filter-count').exists()).toBe(false)
    wrapper.unmount()
  })

  it('retains mode-specific criteria and exposes only the relevant actions', async () => {
    const wrapper = mountFilters({ billing_mode: 'image', status_code: 429, group_id: 7 })
    await flushPromises()
    await wrapper.get('[data-testid="usage-more-filters"]').trigger('click')
    expect(wrapper.text()).toContain('admin.usage.billingMode')
    expect(wrapper.text()).not.toContain('usage.errors.category')
    expect(wrapper.text()).toContain('usage.exportExcel')

    await wrapper.setProps({ mode: 'errors' })
    expect(wrapper.text()).toContain('usage.errors.category')
    expect(wrapper.text()).not.toContain('admin.usage.billingMode')
    expect(wrapper.text()).not.toContain('usage.exportExcel')
    expect(wrapper.props('modelValue')).toMatchObject({ billing_mode: 'image', status_code: 429, group_id: 7 })
    expect(wrapper.get('.pearl-usage-filter-count').text()).toBe('1')

    await wrapper.setProps({ mode: 'ranking' })
    expect(wrapper.text()).toContain('usage.compactionFilter')
    expect(wrapper.text()).not.toContain('usage.errors.category')
    expect(wrapper.text()).not.toContain('admin.usage.billingMode')
    expect(wrapper.find('.pearl-usage-filter-count').exists()).toBe(false)
    await wrapper.setProps({ mode: 'usage' })
    expect(wrapper.get('.pearl-usage-filter-count').text()).toBe('1')
    expect(wrapper.props('modelValue').billing_mode).toBe('image')
    wrapper.unmount()
  })
})
