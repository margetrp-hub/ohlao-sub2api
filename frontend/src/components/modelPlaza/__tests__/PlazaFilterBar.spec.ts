import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PlazaFilterBar from '../PlazaFilterBar.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

describe('model plaza effective-rate facets', () => {
  it('keeps the image group and its platform selectable at an independent image rate', async () => {
    const wrapper = mount(PlazaFilterBar, {
      props: { platforms: ['openai', 'anthropic'], groups: [
        { id: 1, name: 'Mixed group', platform: 'openai', rate: 0.08, rates: [0.08, 0.5] },
        { id: 2, name: 'Token group', platform: 'anthropic', rate: 0.2, rates: [0.2] }
      ], rates: [0.08, 0.2, 0.5], platform: 'all', groupId: 'all', rate: 0.5, search: '' },
      global: { stubs: { PlatformIcon: true, Icon: true } }
    })
    const button = (text: string) => wrapper.findAll('button').find((item) => item.text() === text)!
    expect(button('openai').attributes('disabled')).toBeUndefined()
    expect(button('Mixed group').attributes('disabled')).toBeUndefined()
    expect(button('anthropic').attributes('disabled')).toBeDefined()
    expect(button('Token group').attributes('disabled')).toBeDefined()
    await wrapper.setProps({ groupId: 1, platform: 'openai' })
    expect(button('0.5x').attributes('disabled')).toBeUndefined()
    expect(button('0.08x').attributes('disabled')).toBeUndefined()
    expect(button('0.2x').attributes('disabled')).toBeDefined()
    await button('0.5x').trigger('click')
    expect(wrapper.emitted('update:rate')).toEqual([[0.5]])
    wrapper.unmount()
  })

  it('emits typed native mobile selections and uses the same facet constraints as desktop', async () => {
    const wrapper = mount(PlazaFilterBar, {
      props: { platforms: ['openai', 'anthropic'], groups: [
        { id: 1, name: 'Mixed group', platform: 'openai', rate: 0.08, rates: [0.08, 0.5] },
        { id: 2, name: 'Token group', platform: 'anthropic', rate: 0.2, rates: [0.2] }
      ], rates: [0.08, 0.2, 0.5], platform: 'all', groupId: 'all', rate: 0.5, search: '' },
      global: { stubs: { PlatformIcon: true, Icon: true } }
    })
    const selects = wrapper.findAll('select')
    expect(selects.map((select) => select.attributes('aria-label'))).toEqual([
      'modelPlaza.filters.platformLabel', 'modelPlaza.filters.rateLabel', 'modelPlaza.filters.groupLabel'
    ])
    expect(selects[0].get('option[value="anthropic"]').attributes('disabled')).toBeDefined()
    expect(selects[2].get('option[value="2"]').attributes('disabled')).toBeDefined()
    expect(selects[2].get('option[value="1"]').attributes('disabled')).toBeUndefined()
    await selects[0].setValue('openai')
    await selects[1].setValue('0.5')
    await selects[2].setValue('1')
    expect(wrapper.emitted('update:platform')).toEqual([['openai']])
    expect(wrapper.emitted('update:rate')).toEqual([[0.5]])
    expect(wrapper.emitted('update:groupId')).toEqual([[1]])
    await selects[1].setValue('all')
    await selects[2].setValue('all')
    expect(wrapper.emitted('update:rate')?.[1]).toEqual(['all'])
    expect(wrapper.emitted('update:groupId')?.[1]).toEqual(['all'])
    wrapper.unmount()
  })
})
