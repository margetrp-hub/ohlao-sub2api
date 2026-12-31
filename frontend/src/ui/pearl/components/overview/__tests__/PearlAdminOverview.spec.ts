import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { DashboardStats } from '@/types'
import PearlAdminOverview from '../PearlAdminOverview.vue'

vi.mock('vue-i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
const options = { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } }

describe('Pearl admin overview incomplete response', () => {
  it('shows the accepted server snapshot time and keeps the last successful timestamp on failure', async () => {
    const wrapper = mount(PearlAdminOverview, { ...options, props: { stats: { stats_updated_at: '2026-11-10T02:00:00Z' } as DashboardStats, snapshotAt: '2026-11-10T02:01:00Z' } })
    expect(wrapper.get('time').attributes('datetime')).toBe('2026-11-10T02:01:00Z')
    await wrapper.setProps({ snapshotAt: '2026-11-10T02:02:00Z' })
    expect(wrapper.get('time').attributes('datetime')).toBe('2026-11-10T02:02:00Z')
    await wrapper.setProps({ snapshotError: true })
    expect(wrapper.get('time').attributes('datetime')).toBe('2026-11-10T02:02:00Z')
    expect(wrapper.get('.snapshot-time').text()).toContain('刷新失败')
  })
  it('keeps unavailable numbers unknown instead of throwing or showing a false zero', async () => {
    const wrapper = mount(PearlAdminOverview, { ...options, props: { stats: {} as DashboardStats } })
    await nextTick()
    expect(wrapper.find('.traffic-number .animated-number-content').text()).toBe('—')
    expect(wrapper.find('.billing-value .animated-number-content').text()).toBe('—')
    expect(wrapper.findAll('.billing-detail dd').map(item => item.text())).toEqual(['—', '—'])
    expect(wrapper.find('.traffic-facts').text()).toContain('—')
    expect(wrapper.find('.performance-summary').text()).not.toContain('NaN')
    expect(wrapper.find('.performance-summary').text()).toContain('—')
  })

  it('keeps an actual zero distinct from unavailable values and switches billing periods', async () => {
    const wrapper = mount(PearlAdminOverview, { ...options, props: { stats: { today_requests: 0, today_tokens: 0, total_tokens: 1200, today_actual_cost: 0, total_actual_cost: 4.25, today_account_cost: 0, today_cost: 5, total_account_cost: 2.5, total_cost: 18, rpm: 0, tpm: 0 } as DashboardStats } })
    expect(wrapper.find('.traffic-number').attributes('aria-label') ?? wrapper.find('.traffic-number').text()).toContain('0')
    expect(wrapper.find('.billing-value').text()).toContain('$0.0000')
    expect(wrapper.findAll('.billing-detail dd').map(item => item.text())).toEqual(['$0.0000', '$5.0000'])
    await wrapper.findAll('.period-switch [role="tab"]')[1].trigger('mousedown', { button: 0 })
    expect(wrapper.find('.billing-value .animated-number-accessible').text()).toBe('$4.25')
    expect(wrapper.findAll('.billing-detail dd').map(item => item.text())).toEqual(['$2.5000', '$18.0000'])
  })
})
