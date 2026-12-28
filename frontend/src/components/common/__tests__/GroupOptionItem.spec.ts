import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import GroupOptionItem from '../GroupOptionItem.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ cachedPublicSettings: null }),
}))

describe('GroupOptionItem description layout', () => {
  it('applies multiline and overflow-safe text styles', () => {
    const description = 'First section\nvery-long-unbroken-description-value-that-must-not-overflow'
    const wrapper = mount(GroupOptionItem, {
      props: {
        name: 'Example group',
        platform: 'openai',
        description,
      },
      global: {
        stubs: {
          GroupBadge: true,
        },
      },
    })

    const descriptionElement = wrapper
      .findAll('span')
      .find((element) => element.text() === description)

    expect(descriptionElement).toBeDefined()
    expect(descriptionElement?.classes()).toContain('whitespace-pre-line')
    expect(descriptionElement?.classes()).toContain('[overflow-wrap:anywhere]')
    expect(descriptionElement?.classes()).toContain('line-clamp-3')
    expect(wrapper.find('[title]').attributes('title')).toBe(description)
  })

  it('renders 48h rate change pill and 24h NEW pill when present', () => {
    const wrapper = mount(GroupOptionItem, {
      props: {
        name: 'Promo group',
        platform: 'openai',
        rateMultiplier: 0.08,
        isNew: true,
        recentRateChange: {
          direction: 'down',
          delta: -0.02,
          previous_rate: 0.1,
          changed_at: '2026-12-28T00:00:00Z',
        },
      },
      global: {
        stubs: {
          GroupBadge: true,
        },
      },
    })

    expect(wrapper.text()).toContain('common.newGroupBadge')
    expect(wrapper.text()).toContain('↓ 0.02x')
    expect(wrapper.find('.group-signal-pill--down').exists()).toBe(true)
    expect(wrapper.find('.group-signal-pill--new').exists()).toBe(true)
  })
})
