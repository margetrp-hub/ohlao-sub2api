import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ChannelGroupList from '../ChannelGroupList.vue'
import type { UserAvailableGroup } from '@/api/channels'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ cachedPublicSettings: null }),
}))

describe('ChannelGroupList', () => {
  it('renders 24h NEW and 48h rate-change badges when signals are present', () => {
    const groups: UserAvailableGroup[] = [
      {
        id: 103,
        name: '稳定组',
        platform: 'openai',
        subscription_type: 'standard',
        rate_multiplier: 0.08,
        peak_rate_enabled: false,
        peak_start: '',
        peak_end: '',
        peak_rate_multiplier: 1,
        is_exclusive: false,
        is_new: true,
        recent_rate_change: {
          direction: 'down',
          delta: -0.02,
          previous_rate: 0.1,
          changed_at: '2026-12-28T00:00:00Z',
        },
      },
    ]
    const wrapper = mount(ChannelGroupList, {
      props: { groups, rates: {} },
      global: {
        stubs: {
          Icon: true,
          GroupBadge: true,
        },
      },
    })

    expect(wrapper.find('.workspace-group-signal--new').exists()).toBe(true)
    expect(wrapper.find('.workspace-group-signal--down').text()).toBe('↓ 0.02x')
  })
})
