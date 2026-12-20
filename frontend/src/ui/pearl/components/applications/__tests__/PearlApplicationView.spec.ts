import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import PearlApplicationView from '../PearlApplicationView.vue'

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), auth: {} as any, app: {} as any }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => mocks.app }))
vi.mock('@/stores/adminSettings', () => ({ useAdminSettingsStore: () => ({ customMenuItems: [] }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'studio' }, query: {} }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('vue-i18n', () => ({
  createI18n: () => ({ global: { t: (k: string) => k, locale: { value: 'zh' } } }),
  useI18n: () => ({ locale: { value: 'zh' }, t: (k: string) => k }),
}))
vi.mock('@/theme/workspace-navigation', () => ({ customWorkspace: () => 'creation', isEmbeddedGameMenu: () => false }))
vi.mock('../../../lib/authorizedApplication', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/authorizedApplication')>()
  return { ...actual, authorizeApplicationFrame: mocks.authorize }
})

let wrapper: ReturnType<typeof mount>
let attempts: { resolve: () => void; reject: (error: Error) => void; cancel: ReturnType<typeof vi.fn> }[]
beforeEach(() => {
  attempts = []
  mocks.auth = reactive({ user: { id: 1, balance: 10 }, token: 'test-session', isAdmin: false })
  mocks.app = reactive({ cachedPublicSettings: { custom_menu_items: [{ id: 'studio', label: '生图 / 视频', url: 'https://studio.example.invalid/studio/' }] } })
  mocks.authorize.mockReset().mockImplementation(() => {
    let resolve!: () => void, reject!: (error: Error) => void
    const result = new Promise<void>((ok, fail) => { resolve = ok; reject = fail })
    const cancel = vi.fn(() => reject(new Error('AUTHORIZATION_CANCELLED')))
    attempts.push({ resolve, reject, cancel })
    return { url: `https://studio.example.invalid/studio/?state=${attempts.length}`, result, cancel }
  })
  wrapper = mount(PearlApplicationView, { global: { stubs: {
    AppLayout: { template: '<main><slot /></main>' },
    PearlAccountPage: { template: '<section><slot name="actions"/><slot /></section>' },
    PearlGameView: true,
  } } })
})
afterEach(() => { wrapper?.unmount(); vi.restoreAllMocks() })

describe('Studio frame lifecycle', () => {
  it('authorizes the bundled Studio on the active Sub origin', () => {
    expect(mocks.authorize.mock.calls[0][0]).toBe(`${window.location.origin}/studio/studio.html`)
  })

  it('retains the same iframe across profile and menu refreshes, then reauthorizes a different account', async () => {
    attempts[0].resolve(); await flushPromises()
    const frame = wrapper.get('iframe').element
    mocks.auth.user = { id: 1, balance: 20 }
    mocks.app.cachedPublicSettings = { custom_menu_items: [{ id: 'studio', label: '生图 / 视频', url: 'https://studio.example.invalid/studio/' }] }
    await flushPromises()
    expect(mocks.authorize).toHaveBeenCalledTimes(1)
    expect(wrapper.get('iframe').element).toBe(frame)
    mocks.auth.user = { id: 2, balance: 0 }; await flushPromises()
    expect(attempts[0].cancel).toHaveBeenCalledOnce()
    expect(mocks.authorize).toHaveBeenCalledTimes(2)
    expect(wrapper.get('iframe').element).not.toBe(frame)
    attempts[1].resolve(); await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('lets a failed or cancelled authorization retry without accepting stale success', async () => {
    attempts[0].reject(new Error('AUTHORIZATION_TIMEOUT')); await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('授权暂未完成')
    await wrapper.get('[role="alert"] button').trigger('click'); await flushPromises()
    await wrapper.get('[aria-label="取消快捷登录"]').trigger('click'); await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('已取消')
    attempts[1].resolve(); await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('已取消')
    await wrapper.get('[role="alert"] button').trigger('click'); await flushPromises()
    attempts[2].resolve(); await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('iframe').attributes('src')).toContain('state=3')
  })

  it('never passes auth token to untrusted cross-origin custom menu URLs', async () => {
    mocks.authorize.mockClear()
    mocks.app.cachedPublicSettings = {
      custom_menu_items: [{ id: 'studio', label: '外部创作工具', url: 'https://thirdparty.example.invalid/editor' }],
    }
    await flushPromises()
    expect(mocks.authorize).not.toHaveBeenCalled()
    expect(wrapper.get('iframe').attributes('src')).toBe('https://thirdparty.example.invalid/editor')
  })
})
