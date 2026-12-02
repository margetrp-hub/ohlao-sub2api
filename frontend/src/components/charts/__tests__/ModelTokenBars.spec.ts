import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { ModelStat } from '@/types'
import ModelTokenBars from '../ModelTokenBars.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))

const model = (name: string, tokens: number): ModelStat => ({
  model: name, total_tokens: tokens, requests: 1,
  input_tokens: tokens, output_tokens: 0, cache_creation_tokens: 0,
  cache_read_tokens: 0, cost: 0, actual_cost: 0
})

describe('model token distribution', () => {
  it('uses one linear scale and exposes exact counts alongside abbreviated values', () => {
    const wrapper = mount(ModelTokenBars, { props: { models: [model('a', 2000), model('b', 1000)] } })
    expect(wrapper.findAll('.model-token-fill').map(bar => (bar.element as HTMLElement).style.height)).toEqual(['100%', '50%'])
    expect(wrapper.findAll('li').map(row => row.attributes('title'))).toEqual(['a: 2,000 tokens', 'b: 1,000 tokens'])
  })

  it('does not draw a positive fill for a zero count or fabricate data for an empty response', async () => {
    const wrapper = mount(ModelTokenBars, { props: { models: [model('zero', 0)] } })
    expect(wrapper.find('.model-token-fill').exists()).toBe(false)
    expect(wrapper.find('.model-token-value').text()).toContain('0')
    await wrapper.setProps({ models: [] })
    expect(wrapper.find('ul').exists()).toBe(false)
    expect(wrapper.text()).toBe('dashboard.noDataAvailable')
  })

  it('recalculates the scale after a date-range refresh and retains every model', async () => {
    const wrapper = mount(ModelTokenBars, { props: { models: [model('a', 2000)] } })
    await wrapper.setProps({ models: Array.from({ length: 12 }, (_, index) => model(`model-${index}`, (index + 1) * 1000)) })
    expect(wrapper.findAll('li')).toHaveLength(12)
    const fills = wrapper.findAll('.model-token-fill')
    expect((fills[5].element as HTMLElement).style.height).toBe('50%')
    expect((fills[11].element as HTMLElement).style.height).toBe('100%')
  })
})
