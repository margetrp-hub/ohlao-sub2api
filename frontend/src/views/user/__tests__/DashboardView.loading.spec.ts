import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { useUserDashboardStore } from '@/stores/userDashboard'
import DashboardView from '../DashboardView.vue'
import PearlUserDashboard from '@/ui/pearl/components/overview/PearlUserDashboard.vue'

const api = vi.hoisted(() => ({ stats: vi.fn(), trend: vi.fn(), models: vi.fn(), recent: vi.fn(), quotas: vi.fn(), identity: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ refreshUser: api.identity }) }))
vi.mock('@/api/usage', () => ({ usageAPI: { getDashboardStats: api.stats, getDashboardTrend: api.trend, getDashboardModels: api.models, query: api.recent } }))
vi.mock('@/api/user', () => ({ getMyPlatformQuotas: api.quotas }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))

let wrapper: ReturnType<typeof shallowMount>
let pinia: ReturnType<typeof createPinia>
beforeEach(() => {
  pinia = createPinia(); setActivePinia(pinia)
  vi.clearAllMocks()
  api.stats.mockResolvedValue({ total_requests: 3 })
  api.trend.mockResolvedValue({ trend: [] })
  api.models.mockResolvedValue({ models: [] })
  api.recent.mockResolvedValue({ items: [] })
  api.quotas.mockResolvedValue({ platform_quotas: [] })
  api.identity.mockResolvedValue({})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { wrapper?.unmount(); disposePinia(pinia); vi.restoreAllMocks() })
async function open() {
  wrapper = shallowMount(DashboardView, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' } } } })
  await flushPromises()
}

describe('dashboard independent loading', () => {
  it('keeps the workspace usable and defers the data widgets until initial statistics arrive', async () => {
    let finish!: (value: unknown) => void
    api.stats.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await open()
    expect(wrapper.findComponent(PearlUserDashboard).exists()).toBe(false)
    expect(wrapper.find('.dashboard-skeleton[role="status"]').exists()).toBe(true)
    finish({ total_requests: 7 }); await flushPromises()
    expect(wrapper.getComponent(PearlUserDashboard).props('stats').total_requests).toBe(7)
  })

  it('reuses recent stats on revisit, retains them after failure, and ignores the prior account after reset', async () => {
    await open(); wrapper.unmount(); await open()
    expect(api.stats).toHaveBeenCalledTimes(1)
    const store = useUserDashboardStore()
    api.stats.mockRejectedValueOnce(new Error('offline'))
    await store.load(true)
    expect(store.stats?.total_requests).toBe(3)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    let finish!: (value: unknown) => void
    api.stats.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const old = store.load(true); store.reset()
    expect(store.stats).toBeNull()
    api.stats.mockResolvedValueOnce({ total_requests: 9 }); await store.load()
    finish({ total_requests: 999 }); await old
    expect(store.stats?.total_requests).toBe(9)
    expect(store.failed).toBe(false)
  })
  it('loads all content immediately without repeating the startup identity request', async () => {
    await open()
    expect(api.identity).not.toHaveBeenCalled()
    expect(api.stats).toHaveBeenCalledTimes(1)
    expect(api.trend).toHaveBeenCalledTimes(1)
    expect(api.recent).toHaveBeenCalledTimes(1)
    expect(wrapper.getComponent(PearlUserDashboard).props('stats').total_requests).toBe(3)
    expect(wrapper.find('.dashboard-skeleton').exists()).toBe(false)
  })

  it('recovers from a failed stats request while a profile refresh is still pending', async () => {
    api.stats.mockRejectedValueOnce(new Error('temporary outage'))
    await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('workspace.loadFailed')
    let rejectIdentity!: (reason: Error) => void
    api.identity.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectIdentity = reject }))
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(api.identity).toHaveBeenCalledTimes(1)
    expect(wrapper.getComponent(PearlUserDashboard).props('stats').total_requests).toBe(3)
    expect(wrapper.find('.dashboard-skeleton').exists()).toBe(false)
    rejectIdentity(new Error('profile unavailable'))
    await flushPromises()
    expect(wrapper.find('[role="alert"] button').exists()).toBe(true)
    expect(wrapper.findComponent(PearlUserDashboard).exists()).toBe(true)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
