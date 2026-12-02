import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import ModelPlazaView from '../ModelPlazaView.vue'
import PearlModelPlaza from '@/ui/pearl/components/overview/PearlModelPlaza.vue'

const state = vi.hoisted(() => ({ auth: null as any, get: vi.fn() }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<div data-workspace><slot /></div>' } }))
vi.mock('@/ui/public/PublicSiteLayout.vue', () => ({ default: { template: '<div class="plaza-public"><slot /></div>' } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))
vi.mock('@/components/modelPlaza/PlazaNavBar.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/ui/pearl/components/overview/PearlModelPlaza.vue', () => ({ default: { props: ['response', 'loading', 'error', 'embedded'], emits: ['retry'], template: '<div />' } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ fetchPublicSettings: vi.fn() }) }))
vi.mock('@/api/modelPlaza', () => ({ getModelPlaza: state.get }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
beforeEach(() => { state.auth = reactive({ isAuthenticated: false }); state.get.mockReset().mockResolvedValue({ groups: [], description: '' }) })
describe('model plaza layout', () => {
  it('keeps the same catalog when the current user balance refreshes', async () => {
    state.auth.isAuthenticated = true
    state.auth.user = { id: 1, balance: 10 }
    const wrapper = mount(ModelPlazaView)
    await flushPromises()
    const content = wrapper.getComponent(PearlModelPlaza)
    const catalog = content.props('response')
    state.auth.user = { id: 1, balance: 9 }
    await flushPromises()
    expect(state.get).toHaveBeenCalledTimes(1)
    expect(content.props('response')).toBe(catalog)
    expect(content.props('loading')).toBe(false)
    wrapper.unmount()
  })
  it('drops an old identity response after the visible account changes', async () => {
    state.auth.isAuthenticated = true
    state.auth.user = { id: 1 }
    let finishOld!: (value: unknown) => void
    state.get.mockReturnValueOnce(new Promise(resolve => { finishOld = resolve }))
    const wrapper = mount(ModelPlazaView)
    await flushPromises()
    const oldSignal = state.get.mock.calls[0][0].signal
    const current = { groups: [], description: 'Account two prices' }
    state.get.mockResolvedValueOnce(current)
    state.auth.user = { id: 2 }
    await flushPromises()
    expect(oldSignal.aborted).toBe(true)
    finishOld({ groups: [], description: 'Private old prices' })
    await flushPromises()
    expect(wrapper.getComponent(PearlModelPlaza).props('response')).toEqual(current)
    wrapper.unmount()
  })
  it('keeps logged-in direct links in the workspace without an embedded query', async () => {
    state.auth.isAuthenticated = true
    const wrapper = mount(ModelPlazaView, { global: { stubs: { AppLayout: { template: '<div data-workspace><slot /></div>' }, PearlModelPlaza: true, PlazaNavBar: true, UiThemeSwitcher: true, RouterLink: true } } })
    await flushPromises()
    expect(wrapper.find('[data-workspace]').exists()).toBe(true)
    expect(wrapper.find('.plaza-public').exists()).toBe(false)
    state.auth.isAuthenticated = false
    await flushPromises()
    expect(wrapper.find('[data-workspace]').exists()).toBe(false)
    expect(wrapper.find('.plaza-public').exists()).toBe(true)
    wrapper.unmount()
  })

  it.each([false, true])('recovers after a failed request without overlapping retries (authenticated: %s)', async (authenticated) => {
    state.auth.isAuthenticated = authenticated
    state.get.mockRejectedValueOnce(new Error('Network unavailable'))
    const wrapper = mount(ModelPlazaView, { global: { stubs: { UiThemeSwitcher: true, RouterLink: true } } })
    await flushPromises()
    const content = wrapper.getComponent(PearlModelPlaza)
    expect(content.props()).toMatchObject({ loading: false, error: true, response: null })

    let finish!: (value: { groups: never[]; description: string }) => void
    state.get.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    content.vm.$emit('retry')
    content.vm.$emit('retry')
    await wrapper.vm.$nextTick()
    expect(state.get).toHaveBeenCalledTimes(2)
    expect(content.props()).toMatchObject({ loading: true, error: false })

    const recovered = { groups: [], description: 'Restored catalog' }
    finish(recovered)
    await flushPromises()
    expect(content.props()).toMatchObject({ loading: false, error: false, response: recovered })
    expect(wrapper.find('[data-workspace]').exists()).toBe(authenticated)
    wrapper.unmount()
  })
})
