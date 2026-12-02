import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import type { UserDashboardStats as UserStatsType } from '@/api/usage'
import UserDashboardStats from '../dashboard/UserDashboardStats.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

function mountStats(isSimple = false) {
  return mount(UserDashboardStats, {
    props: {
      stats: {} as UserStatsType,
      balance: 10,
      isSimple,
      platformQuotas: [],
    },
    global: {
      stubs: {
        Icon: true,
      },
    },
  })
}

describe('UserDashboardStats layout semantics', () => {
  it('exposes one continuous metric group with stable roles', () => {
    const wrapper = mountStats()
    const group = wrapper.get('.dashboard-stat-group')
    const cards = group.findAll('.dashboard-stat-card')

    expect(wrapper.findAll('.dashboard-stat-group')).toHaveLength(1)
    expect(cards.map((card) => card.attributes('data-stat-metric'))).toEqual([
      'balance',
      'keys',
      'requests',
      'cost',
      'tokens',
      'total-tokens',
      'performance',
      'latency',
    ])
    expect(cards.filter((card) => card.attributes('data-stat-priority') === 'primary')
      .map((card) => card.attributes('data-stat-metric'))).toEqual(['balance', 'cost'])
    expect(cards.filter((card) => card.attributes('data-stat-span') === 'wide')
      .map((card) => card.attributes('data-stat-metric'))).toEqual(['balance', 'cost'])
  })

  it('keeps simple mode in the same group without inventing a balance card', () => {
    const wrapper = mountStats(true)
    const group = wrapper.get('.dashboard-stat-group')

    expect(group.find('[data-stat-metric="balance"]').exists()).toBe(false)
    expect(group.findAll('.dashboard-stat-card')).toHaveLength(7)
  })
})
