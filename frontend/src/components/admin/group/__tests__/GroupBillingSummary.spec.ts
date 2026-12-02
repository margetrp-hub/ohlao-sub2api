import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import GroupBillingSummary from '../GroupBillingSummary.vue'
import zh from '@/i18n/locales/zh/admin/overview'

const base = () => ({ platform: 'openai', rate_multiplier: 0.12, subscription_type: 'standard',
  peak_rate_enabled: true, peak_start: '09:00', peak_end: '18:00', peak_rate_multiplier: 2,
  force_openai_fast: false, free_openai_fast: false, long_context_pricing_enabled: true,
  openai_ultrafast: { enabled: true, models: ['gpt-6-astra', 'gpt-6.1-sol'], multiplier: 6, no_long_context: true },
})
const mountSummary = (group = base()) => mount(GroupBillingSummary, {
  props: { group }, global: { plugins: [createI18n({ legacy: false, locale: 'zh', messages: { zh: { admin: { groups: zh.groups } } } })] },
})

describe('group billing summary', () => {
  it('separates the group rate and UltraFast example, without applying a dormant subscription peak', () => {
    const wrapper = mountSummary()
    expect(wrapper.get('[data-billing="regular"]').text()).toContain('0.12')
    expect(wrapper.get('[data-billing="ultra"]').text()).toContain('0.72')
    expect(wrapper.find('[data-billing="peak"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('gpt-6-astra')
    expect(wrapper.text()).not.toContain('示例未含')
    expect(wrapper.find('button[aria-label="计费口径"]').exists()).toBe(true)
    wrapper.unmount()
  })
  it('updates subscription peak examples and removes them when disabled', async () => {
    const group = { ...base(), subscription_type: 'subscription' }
    const wrapper = mountSummary(group)
    expect(wrapper.get('[data-billing="peak"]').text()).toContain('0.24')
    expect(wrapper.get('[data-billing="ultra-peak"]').text()).toContain('1.44')
    await wrapper.setProps({ group: { ...group, peak_rate_enabled: false } })
    expect(wrapper.find('[data-billing="peak"]').exists()).toBe(false)
    wrapper.unmount()
  })
  it('keeps a cleared field distinct from a legitimate zero price', async () => {
    const wrapper = mountSummary()
    await wrapper.setProps({ group: { ...base(), rate_multiplier: '' } })
    expect(wrapper.get('[data-billing="regular"]').text()).toBe('—')
    expect(wrapper.get('[data-billing="ultra"]').text()).toBe('—')
    await wrapper.setProps({ group: { ...base(), rate_multiplier: 0 } })
    expect(wrapper.get('[data-billing="regular"]').text()).toContain('0.00')
    wrapper.unmount()
  })
})
