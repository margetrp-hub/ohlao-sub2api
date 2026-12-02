import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AccountTableFilters from '../AccountTableFilters.vue'
import ResourceWorkspace from '@/ui/pearl/components/resources/ResourceWorkspace.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const SelectStub = {
  name: 'Select',
  props: ['modelValue', 'options', 'ariaLabel'],
  emits: ['update:modelValue', 'change'],
  template: '<button type="button" :aria-label="ariaLabel">{{ modelValue }}</button>',
}
const SearchInputStub = {
  name: 'SearchInput',
  props: ['modelValue'],
  emits: ['update:modelValue', 'search'],
  template: '<input :value="modelValue" />',
}
const wrappers: ReturnType<typeof mount>[] = []
afterEach(() => { wrappers.forEach(wrapper => wrapper.unmount()); wrappers.length = 0 })

function mountFilters(filters: Record<string, unknown> = {}) {
  const wrapper = mount(AccountTableFilters, {
    attachTo: document.body,
    props: { searchQuery: 'channel', filters, groups: [{ id: 7, name: '活动专属' }] as any },
    global: { stubs: { Select: SelectStub, SearchInput: SearchInputStub } },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('account toolbar filters', () => {
  it('keeps secondary criteria and selected group through disclosure and Escape', async () => {
    const criteria = { platform: 'openai', status: 'active', type: 'oauth', privacy_mode: 'training_off', group: '7', custom_query: 'preserve' }
    const wrapper = mountFilters(criteria)
    const trigger = wrapper.get('[data-testid="account-more-filters"]')
    const panel = wrapper.get('[data-testid="account-advanced-filters"]')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('.account-filter-count').text()).toBe('3')
    expect(panel.attributes('data-open')).toBe('false')
    await trigger.trigger('click')
    expect(panel.attributes('data-open')).toBe('true')
    const group = wrapper.findAllComponents(SelectStub).find(select => select.props('options').some((option: { value: unknown }) => option.value === '7'))!
    expect(group.props('modelValue')).toBe('7')
    expect(group.props('options').find((option: { value: unknown }) => option.value === '7').label).toBe('活动专属')
    await panel.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
    await trigger.trigger('click')
    expect(group.props('modelValue')).toBe('7')
    expect(wrapper.emitted('update:filters')).toBeUndefined()
  })

  it('updates each existing filter without discarding other criteria and keeps clearing reachable', async () => {
    const criteria = { platform: 'openai', status: 'active', type: 'oauth', privacy_mode: '__unset__', group: '7', custom_query: 'preserve' }
    const wrapper = mountFilters(criteria)
    expect(wrapper.findAllComponents(SelectStub)).toHaveLength(5)
    const type = wrapper.findAllComponents(SelectStub).find(select => select.props('options').some((option: { value: unknown }) => option.value === 'setup-token'))!
    type.vm.$emit('update:modelValue', '')
    type.vm.$emit('change')
    await flushPromises()
    const emitted = wrapper.emitted('update:filters')![0]![0]
    expect(emitted).toEqual({ ...criteria, type: '' })
    expect(wrapper.emitted('change')).toHaveLength(1)
    await wrapper.setProps({ filters: emitted as Record<string, unknown> })
    expect(wrapper.get('.account-filter-count').text()).toBe('2')
    const search = wrapper.getComponent(SearchInputStub)
    search.vm.$emit('update:modelValue', 'new channel')
    search.vm.$emit('search')
    expect(wrapper.emitted('update:searchQuery')![0]).toEqual(['new channel'])
    expect(wrapper.emitted('change')).toHaveLength(2)
  })

  it('puts the account summary first in a shared control surface without changing other resources', () => {
    const wrapper = mount(ResourceWorkspace, {
      props: { title: '账号', total: 16, pageCount: 16, loading: false, kind: 'accounts', metrics: [{ label: '调度开启', value: 9, icon: 'active' }] },
      slots: { filters: '<div data-testid="filters">filters</div>' },
    })
    wrappers.push(wrapper)
    const control = wrapper.get('.resource-control-surface')
    expect(control.classes()).toContain('resource-control-accounts')
    expect(control.element.children[0]!.classList.contains('resource-summary')).toBe(true)
    expect(control.element.children[1]!.classList.contains('resource-filters')).toBe(true)
    expect(control.text()).toContain('本页 16')
  })
})
