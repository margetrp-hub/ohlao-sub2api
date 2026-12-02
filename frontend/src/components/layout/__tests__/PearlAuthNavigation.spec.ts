import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, onUnmounted, ref } from 'vue'
import { createMemoryHistory, createRouter, RouterLink } from 'vue-router'
import { useMediaQuery } from '@vueuse/core'
import AuthLayout from '../AuthLayout.vue'
import PearlRouteOutlet from '../PearlRouteOutlet.vue'
import PearlAuthLayout from '@/ui/pearl/components/header/PearlAuthLayout.vue'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: {}, fetchPublicSettings: vi.fn() }) }))
vi.mock('@/theme/ui-theme-registry', () => ({ useUiTheme: vi.fn() }))
vi.mock('@/ui/public/siteConfig', () => ({ usePublicSite: () => ({ name: ref('Sub2API'), logo: ref('') }) }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ locale: ref('zh'), t: (key: string) => key }) }))
vi.mock('@vueuse/core', async original => ({ ...await original<typeof import('@vueuse/core')>(), useMediaQuery: () => reduced }))
const reduced = ref(false)
const disposed: string[] = []
const animations: { element: Element; duration: number; cancel: ReturnType<typeof vi.fn> }[] = []
const originalAnimate = Element.prototype.animate
let wrapper: VueWrapper | undefined
const page = (name: string, target: string) => defineComponent({
  setup() {
    const password = ref('')
    onUnmounted(() => disposed.push(name))
    return () => h(AuthLayout, {}, {
      default: () => [h('h2', { class: 'pearl-auth-heading' }, name), h('form', { class: 'pearl-auth-form' }, [h('input', { type: 'password', value: password.value, onInput: (event: Event) => { password.value = (event.target as HTMLInputElement).value } })])],
      footer: () => h(RouterLink, { to: target }, () => target),
    })
  },
})
async function start() {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/login', component: page('Login', '/register'), meta: { authLayout: true } },
    { path: '/register', component: page('Register', '/login'), meta: { authLayout: true } },
    { path: '/forgot-password', component: page('Recovery', '/login'), meta: { authLayout: true } },
    { path: '/docs', component: { template: '<main>Docs</main>' } },
  ] })
  await router.push('/login')
  wrapper = mount(PearlRouteOutlet, { global: {
    plugins: [router],
    stubs: { LocaleSwitcher: true, PearlAppearance: true, PearlTypewriter: true, PearlAuthPlatforms: true, PearlPointerTrail: true, PearlBrandMark: true, PearlAuthMedia: { template: '<video />' } },
  } })
  await flushPromises()
  expect(wrapper.findComponent(PearlAuthLayout).exists()).toBe(true)
  expect(wrapper.find('input').exists()).toBe(true)
  return router
}
beforeEach(() => {
  reduced.value = false
  disposed.length = 0
  animations.length = 0
  Element.prototype.animate = function (_frames, options) {
    const cancel = vi.fn()
    animations.push({ element: this, duration: Number((options as KeyframeAnimationOptions).duration), cancel })
    return { cancel, pause: vi.fn() } as unknown as Animation
  }
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined; Element.prototype.animate = originalAnimate })

describe('one authentication scene', () => {
  it('keeps scene/video mounted through register, back and recovery while disposing private form state', async () => {
    const router = await start()
    const frame = wrapper!.get('.pearl-auth-frame').element
    const video = wrapper!.get('video').element
    await wrapper!.get('input').setValue('private-draft')
    await wrapper!.get('a[href="/register"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/register')
    expect(wrapper!.get('.pearl-auth-frame').element).toBe(frame)
    expect(wrapper!.get('video').element).toBe(video)
    expect(wrapper!.get('.pearl-auth-content').attributes('aria-label')).toBe('auth.createAccount')
    expect((wrapper!.get('input').element as HTMLInputElement).value).toBe('')
    expect(disposed).toEqual(['Login'])
    expect(animations.filter(item => item.duration === 320).every(item => item.element.classList.contains('pearl-auth-switch'))).toBe(true)
    const initialEntrances = animations.filter(item => item.duration === 520).length
    router.back(); await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
    expect((wrapper!.get('input').element as HTMLInputElement).value).toBe('')
    await router.push('/forgot-password'); await flushPromises()
    expect(wrapper!.get('video').element).toBe(video)
    expect(animations.filter(item => item.duration === 520)).toHaveLength(initialEntrances)
    await router.push('/docs'); await flushPromises()
    expect(wrapper!.find('.pearl-auth-shell').exists()).toBe(false)
    expect(animations.every(item => item.cancel.mock.calls.length > 0)).toBe(true)
  })

  it('leaves the form and draft usable on pending/cancelled/failed navigation and permits retry', async () => {
    const router = await start()
    const video = wrapper!.get('video').element
    await wrapper!.get('input').setValue('retained-draft')
    let resolve!: (result: boolean) => void
    const remove = router.beforeEach(to => to.path === '/register' ? new Promise<boolean>(done => { resolve = done }) : true)
    const pending = router.push('/register'); await flushPromises()
    expect((wrapper!.get('input').element as HTMLInputElement).value).toBe('retained-draft')
    resolve(false); await pending; remove()
    const error = vi.fn(); router.onError(error)
    router.addRoute({ path: '/broken', component: () => Promise.reject(new Error('chunk unavailable')), meta: { authLayout: true } })
    await expect(router.push('/broken')).rejects.toThrow('chunk unavailable')
    expect(error).toHaveBeenCalledOnce()
    expect(disposed).toEqual([])
    expect((wrapper!.get('input').element as HTMLInputElement).value).toBe('retained-draft')
    await router.push('/register'); await flushPromises()
    expect(wrapper!.get('video').element).toBe(video)
    expect(wrapper!.findAll('.pearl-auth-shell')).toHaveLength(1)
  })

  it('cancels a reversed transition and respects a live reduced-motion change', async () => {
    const router = await start()
    await router.push('/register'); await nextTick()
    const first = animations.at(-1)!
    expect(first.duration).toBe(320)
    await router.push('/login'); await nextTick()
    expect(first.cancel).toHaveBeenCalled()
    reduced.value = true; await nextTick()
    expect(animations.at(-1)!.cancel).toHaveBeenCalled()
    const count = animations.length
    await router.push('/register'); await nextTick()
    expect(animations).toHaveLength(count)
    expect(wrapper!.get('.pearl-auth-content').text()).toContain('Register')
    expect(useMediaQuery('(prefers-reduced-motion: reduce)').value).toBe(true)
  })
})
