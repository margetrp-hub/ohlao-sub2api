import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PearlGroupBadge from './PearlGroupBadge.vue'

describe('PearlGroupBadge rate display', () => {
  it('renders single selling rate without strikethrough when no user custom rate exists', () => {
    const wrapper = mount(PearlGroupBadge, {
      props: {
        groupId: 109,
        name: 'ChatGPT 特价',
        platform: 'openai',
        rate: 0.06,
      },
    })
    expect(wrapper.find('.pearl-group-rate s').exists()).toBe(false)
    expect(wrapper.find('.pearl-group-rate').text()).toBe('0.06×')
  })

  it('suppresses strikethrough when userRate equals rate within floating-point epsilon', () => {
    const wrapper = mount(PearlGroupBadge, {
      props: {
        groupId: 109,
        name: 'ChatGPT 特价',
        platform: 'openai',
        rate: 0.06,
        userRate: 0.060000000000000005,
      },
    })
    expect(wrapper.find('.pearl-group-rate s').exists()).toBe(false)
    expect(wrapper.find('.pearl-group-rate').text()).toContain('0.06')
  })

  it('shows subsite rate struck through when VIP custom rate differs', () => {
    const wrapper = mount(PearlGroupBadge, {
      props: {
        groupId: 109,
        name: 'ChatGPT 特价',
        platform: 'openai',
        rate: 0.06,
        userRate: 0.05,
      },
    })
    expect(wrapper.find('.pearl-group-rate s').text()).toBe('0.06×')
    expect(wrapper.find('.pearl-group-rate').text()).toBe('0.06×0.05×')
  })
})
