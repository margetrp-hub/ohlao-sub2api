import { reactive } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import GroupUltrafastFields from '../GroupUltrafastFields.vue'
import { createUltrafastForm } from '@/views/admin/groupsUltrafast'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

describe('group UltraFast controls', () => {
  it('keeps new groups disabled and edits the group contract when enabled', async () => {
    const policy = reactive(createUltrafastForm())
    const wrapper = mount(GroupUltrafastFields, { props: { modelValue: policy } })
    expect(policy.enabled).toBe(false)
    expect(wrapper.find('input[type="number"]').exists()).toBe(false)
    await wrapper.get('[role="switch"]').trigger('click')
    expect(policy.enabled).toBe(true)
    await wrapper.get('input[type="number"]').setValue('4')
    const models = wrapper.get('input[type="text"]')
    await models.setValue('gpt-test-ultrafast')
    await models.trigger('keydown', { key: 'Enter' })
    expect(policy.multiplier).toBe(4)
    expect(policy.models).toContain('gpt-test-ultrafast')
    await wrapper.get('[aria-label="admin.groups.openaiUltrafast.noLongContext"]').trigger('click')
    expect(policy.no_long_context).toBe(false)
    await wrapper.get('[aria-label="admin.groups.openaiUltrafast.title"]').trigger('click')
    expect(policy.enabled).toBe(false)
    expect(wrapper.find('input[type="number"]').exists()).toBe(false)
  })

  it('loads saved rules without mutating the source group while editing', () => {
    const saved = { enabled: true, models: ['gpt-existing'], multiplier: 6, no_long_context: false }
    const form = createUltrafastForm(saved)
    form.models.push('gpt-new')
    expect(saved.models).toEqual(['gpt-existing'])
    expect(form.enabled).toBe(true)
    expect(form.no_long_context).toBe(false)
  })

  it('allows the default and decimal multipliers through native form validation', async () => {
    const policy = reactive(createUltrafastForm({ enabled: true, models: [], multiplier: 6, no_long_context: true }))
    const wrapper = mount(GroupUltrafastFields, { props: { modelValue: policy } })
    const input = wrapper.get<HTMLInputElement>('input[type="number"]')
    expect(input.element.checkValidity()).toBe(true)
    await input.setValue('0.12')
    expect(input.element.checkValidity()).toBe(true)
    await input.setValue('0')
    expect(input.element.checkValidity()).toBe(false)
    await input.setValue('')
    expect(input.element.checkValidity()).toBe(false)
    wrapper.unmount()
  })
})
