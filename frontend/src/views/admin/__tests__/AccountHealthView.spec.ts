import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccountHealthView from '../AccountHealthView.vue'

const api = vi.hoisted(() => ({ snapshot: vi.fn(), getSettings: vi.fn(), updateSettings: vi.fn(), isolate: vi.fn(), resume: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(), theme: 'cute-space' }))
vi.mock('@/api/admin', () => ({ adminAPI: { accountHealth: api } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => api }))
vi.mock('@/theme/ui-theme-registry', async () => {
  const { computed } = await import('vue')
  return { useUiTheme: () => ({ activeThemeId: computed(() => api.theme) }) }
})
vi.mock('vue-i18n', async (importOriginal) => {
  const { ref } = await import('vue')
  return { ...(await importOriginal<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key, locale: ref('zh') }) }
})

const settings = { enabled: true, auto_isolate: false, window_minutes: 10, min_samples: 10, isolate_err_rate: .5, recover_err_rate: .2, cooldown_minutes: 30, interval_seconds: 60 }
const row = (override = {}) => ({ account_id: 1, name: 'Long account label', platform: 'openai', score: null, err_rate: null, total: 0, errors: 0, state: 'unknown', observation_state: 'unknown', blocked_reasons: [], isolated: false, evaluated_at: new Date().toISOString(), stale: false, ...override })
const report = (items: ReturnType<typeof row>[], stale = false) => ({ items, count: items.length, stale, enabled: true, last_attempt_at: new Date().toISOString(), last_success_at: new Date().toISOString() })
const mounted: ReturnType<typeof mount>[] = []
const render = () => {
  const wrapper = mount(AccountHealthView, { global: { stubs: { AppLayout: { template: '<main><slot /></main>' }, BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' }, Icon: true, RouterLink: true } } })
  mounted.push(wrapper)
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  api.theme = 'cute-space'
  api.getSettings.mockResolvedValue({ ...settings })
  api.snapshot.mockResolvedValue(report([row()]))
})
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()) })

describe('Account health evidence states', () => {
  it('shows no score or green status without enough samples', async () => {
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('.health-state').attributes('data-state')).toBe('unknown')
    expect(wrapper.find('.health-score strong').text()).toBe('—')
    expect(wrapper.find('.health-policy').text()).toContain('只读观察')
  })

  it('keeps real isolation visible even after samples disappear', async () => {
    api.snapshot.mockResolvedValue(report([row({ state: 'isolated', isolated: true, blocked_reasons: ['cooldown'] })]))
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('.health-state').attributes('data-state')).toBe('isolated')
    expect(wrapper.find('.health-account-footer button').text()).toBe('解除健康隔离')
  })

  it('disables mutations for stale observations and other controllers cooldowns', async () => {
    api.snapshot.mockResolvedValue(report([row()], true))
    const stale = render(); await flushPromises()
    expect(stale.find('.health-state').attributes('data-state')).toBe('stale')
    expect((stale.find('.health-account-footer button').element as HTMLButtonElement).disabled).toBe(true)
    api.snapshot.mockResolvedValue(report([row({ state: 'restricted', blocked_reasons: ['cooldown'] })]))
    const foreign = render(); await flushPromises()
    expect((foreign.find('.health-account-footer button').element as HTMLButtonElement).disabled).toBe(true)
    expect(api.resume).not.toHaveBeenCalled()
  })

  it('refreshes and reports a CAS conflict without claiming success', async () => {
    api.snapshot.mockResolvedValue(report([row({ state: 'isolated', isolated: true, blocked_reasons: ['cooldown'] })]))
    api.resume.mockRejectedValue(new Error('cooldown changed'))
    const wrapper = render(); await flushPromises()
    await wrapper.find('.health-account-footer button').trigger('click'); await flushPromises()
    expect(api.resume).toHaveBeenCalledWith(1)
    expect(api.showError).toHaveBeenCalled()
    expect(api.showSuccess).not.toHaveBeenCalled()
    expect(api.snapshot).toHaveBeenCalledTimes(2)
  })

  it('keeps original mode outside branded components', async () => {
    api.theme = 'sub2api-original'
    const wrapper = render(); await flushPromises()
    expect(wrapper.find('.ohl-surface').exists()).toBe(false)
    expect(wrapper.find('.ohl-action').exists()).toBe(false)
  })
})
