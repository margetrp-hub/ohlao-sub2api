import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { useNavigationLoading } from '@/composables/useNavigationLoading'
import { installPearlNavigationFeedback, installPearlPageMotion } from '../pageMotion'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const page = (name: string) => defineComponent({ render: () => h('div', [h('aside', 'Navigation'), h('main', { class: 'pearl-main' }, name)]) })
const createTestRouter = () => createRouter({ history: createMemoryHistory(), routes: [
  { path: '/first', name: 'First', component: page('First') },
  { path: '/second', name: 'Second', component: page('Second') },
  { path: '/home', name: 'Home', component: page('Website transfer') },
] })
let router: ReturnType<typeof createTestRouter>
let loading: ReturnType<typeof useNavigationLoading>
let motion: ReturnType<typeof installPearlPageMotion>
let removeFeedback: () => void
let wrapper: ReturnType<typeof mount>
let reduce = false
let onMotionChange: (() => void) | undefined
let played: Array<{ element: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void; cancel: ReturnType<typeof vi.fn> }>
let motionBounds: DOMRectReadOnly

beforeEach(async () => {
  reduce = false
  played = []
  motionBounds = { width: 1000, height: 600, top: 60, left: 0, right: 1000, bottom: 660, x: 0, y: 60, toJSON: () => ({}) }
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() => this.callback([{ target, boundingClientRect: motionBounds } as IntersectionObserverEntry], this as unknown as IntersectionObserver))
    }
    disconnect() {}
  })
  vi.spyOn(window, 'matchMedia').mockImplementation(() => ({
    get matches() { return reduce }, media: '', onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => { onMotionChange = listener as () => void },
    removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
  }))
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: vi.fn(function (this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const cancel = vi.fn()
    const completion = deferred<void>()
    played.push({ element: this, frames, options, finish: () => completion.resolve(), cancel })
    return { cancel, finished: completion.promise }
  }) })
  router = createTestRouter()
  await router.push('/first')
  wrapper = mount(defineComponent({ render: () => h('div', { id: 'app' }, [h(RouterView)]) }), { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  loading = useNavigationLoading()
  removeFeedback = installPearlNavigationFeedback(router, loading)
  motion = installPearlPageMotion(router)
})

afterEach(() => {
  motion?.dispose()
  removeFeedback?.()
  wrapper?.unmount()
  document.body.innerHTML = ''
  Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Pearl page transitions', () => {
  it('finishes the reading surface before the ink, which remains interruptible', async () => {
    await motion.reveal()
    expect(played[0].options.duration).toBeLessThan(played[1].options.duration as number)
    played[0].finish()
    await flushPromises()
    expect(played[1].element.isConnected).toBe(true)
    expect(played[1].cancel).not.toHaveBeenCalled()
    document.dispatchEvent(new Event('pointerdown'))
    expect(played[1].cancel).toHaveBeenCalledOnce()
    expect(document.querySelector('.pearl-navigation-ink')).toBeNull()
  })

  it('removes a completed ink layer without affecting a later page', async () => {
    await motion.reveal()
    played[0].finish()
    played[1].finish()
    await flushPromises()
    expect(document.querySelector('.pearl-navigation-ink')).toBeNull()
    await router.push('/second')
    await flushPromises()
    expect(played[3].element.isConnected).toBe(true)
    expect(played[3].cancel).not.toHaveBeenCalled()
  })
  it('keeps the old page visible during lazy loading, then reveals only the new main', async () => {
    vi.useFakeTimers()
    const chunk = deferred<ReturnType<typeof page>>()
    router.addRoute({ path: '/slow', name: 'Slow', component: () => chunk.promise })
    const navigation = router.push('/slow')
    await flushPromises()
    expect(loading.isLoading.value).toBe(false)
    expect(wrapper.get('main').text()).toBe('First')
    await vi.advanceTimersByTimeAsync(100)
    expect(loading.isLoading.value).toBe(true)
    expect(played).toHaveLength(0)
    chunk.resolve(page('Ready'))
    await navigation
    await flushPromises()
    expect(loading.isLoading.value).toBe(false)
    expect(wrapper.get('main').text()).toBe('Ready')
    expect(played).toHaveLength(2)
    expect(played[0].element).toBe(wrapper.get('main').element)
    expect(played[0].frames.every(frame => !('transform' in frame))).toBe(true)
    expect(played[0].frames.every(frame => !('maskImage' in frame))).toBe(true)
    expect(played[1].element.style.pointerEvents).toBe('none')
    expect(played[1].element.style.maskImage).toBe('')
    expect(played[1].element.style.filter).toBe('')
    expect(played[1].element.style.background).not.toContain('svg')
    expect(played[0].frames.at(-1)?.opacity).toBe(1)
  })

  it('starts the ink bloom within the viewport even on a long dashboard', async () => {
    motionBounds = {
      width: 1000, height: 5000, top: 60, left: 0, right: 1000, bottom: 5060,
      x: 0, y: 60, toJSON: () => ({}),
    }
    const geometry = vi.spyOn(wrapper.get('main').element, 'getBoundingClientRect')
    await motion.reveal()
    const layer = played[1].element
    const center = parseFloat(layer.style.top) + parseFloat(layer.style.height) / 2 - 60
    expect(center).toBeGreaterThan(0)
    expect(center).toBeLessThan(window.innerHeight - 60)
    expect(geometry).not.toHaveBeenCalled()
  })

  it('does not flash loading or replay a page for query-only filtering', async () => {
    vi.useFakeTimers()
    await router.push('/first?model=grok')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(200)
    expect(played).toHaveLength(0)
    expect(loading.isLoading.value).toBe(false)
    expect(wrapper.get('main').text()).toBe('First')
  })

  it('does not let an older cancelled navigation end the newer load', async () => {
    vi.useFakeTimers()
    const older = deferred<ReturnType<typeof page>>()
    const newer = deferred<ReturnType<typeof page>>()
    router.addRoute({ path: '/older', component: () => older.promise })
    router.addRoute({ path: '/newer', component: () => newer.promise })
    const oldNavigation = router.push('/older')
    await flushPromises()
    const newNavigation = router.push('/newer')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(100)
    older.resolve(page('Old'))
    await oldNavigation
    expect(loading.isLoading.value).toBe(true)
    expect(wrapper.get('main').text()).toBe('First')
    newer.resolve(page('New'))
    await newNavigation
    await flushPromises()
    expect(loading.isLoading.value).toBe(false)
    expect(wrapper.get('main').text()).toBe('New')
    expect(played).toHaveLength(2)
  })

  it('clears a failed import without blanking the old page and allows the next navigation', async () => {
    const chunk = deferred<ReturnType<typeof page>>()
    router.addRoute({ path: '/broken', component: () => chunk.promise })
    const navigation = router.push('/broken').catch(error => error)
    await flushPromises()
    chunk.reject(new Error('Missing chunk'))
    expect(await navigation).toBeInstanceOf(Error)
    expect(loading.isNavigating.value).toBe(false)
    expect(wrapper.get('main').text()).toBe('First')
    expect(played).toHaveLength(0)
    await router.push('/second')
    await flushPromises()
    expect(wrapper.get('main').text()).toBe('Second')
    expect(played).toHaveLength(2)
  })

  it('respects a permission guard cancellation', async () => {
    const removeGuard = router.beforeEach(to => to.path === '/second' ? false : undefined)
    await router.push('/second')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/first')
    expect(loading.isNavigating.value).toBe(false)
    expect(played).toHaveLength(0)
    removeGuard()
  })

  it('does not animate or hold the external website entry', async () => {
    await router.push('/home')
    await flushPromises()
    expect(loading.isNavigating.value).toBe(false)
    expect(played).toHaveLength(0)
  })

  it('leaves authentication entrance to its layout without a second panel fade', async () => {
    router.addRoute({ path: '/auth-test', component: defineComponent({ render: () => h('div', { class: 'pearl-auth-shell' }, h('main', { class: 'pearl-auth-form-region' }, 'Login')) }) })
    await router.push('/auth-test')
    await flushPromises()
    expect(wrapper.get('main').text()).toBe('Login')
    expect(played).toHaveLength(0)
    expect(document.querySelector('.pearl-navigation-ink')).toBeNull()
  })

  it('cancels an obsolete reveal on rapid navigation and removes all hooks on disposal', async () => {
    await router.push('/second')
    await flushPromises()
    const firstAnimation = played[0]
    await router.push('/first')
    await flushPromises()
    expect(firstAnimation.cancel).toHaveBeenCalledOnce()
    expect(played).toHaveLength(4)
    motion.dispose()
    expect(played[2].cancel).toHaveBeenCalledOnce()
    expect(document.querySelector('.pearl-navigation-ink')).toBeNull()
    await router.push('/second')
    await flushPromises()
    expect(played).toHaveLength(4)
  })

  it('shows final content directly under reduced motion and cancels an active reveal when enabled', async () => {
    await motion.reveal()
    expect(played).toHaveLength(2)
    reduce = true
    onMotionChange?.()
    expect(played[0].cancel).toHaveBeenCalledOnce()
    await router.push('/second')
    await flushPromises()
    expect(played).toHaveLength(2)
    expect(wrapper.get('main').text()).toBe('Second')
  })

  it.each(['pointerdown', 'keydown'])('reveals content immediately when the user interacts with %s', async (event) => {
    await motion.reveal()
    document.dispatchEvent(new Event(event))
    expect(played[0].cancel).toHaveBeenCalledOnce()
    expect(wrapper.get('main').text()).toBe('First')
  })

  it('clears decorative work when the page becomes hidden', async () => {
    await motion.reveal()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(played[0].cancel).toHaveBeenCalledOnce()
  })

  it('falls back to normal navigation when Web Animations is unavailable', async () => {
    Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    await router.push('/second')
    await flushPromises()
    expect(wrapper.get('main').text()).toBe('Second')
    expect(played).toHaveLength(0)
  })
})
