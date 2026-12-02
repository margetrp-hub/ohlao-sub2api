import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useOnboardingTour } from '../useOnboardingTour'
import { useOnboardingStore } from '@/stores/onboarding'

const driverMock = vi.hoisted(() => vi.fn())
vi.mock('driver.js', () => ({ driver: driverMock }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1, role: 'admin' }, isSimpleMode: false }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/components/Guide/steps', () => ({
  getAdminSteps: () => [{ element: '#tour-target' }, { element: '#tour-next' }], getUserSteps: () => [],
}))

let wrapper: ReturnType<typeof mount> | undefined
let tour: ReturnType<typeof useOnboardingTour>
let active = false
const moveNext = vi.fn()
const destroy = vi.fn()
function start() {
  wrapper = mount(defineComponent({ setup() { tour = useOnboardingTour({ autoStart: false }); return () => null } }))
}
function addTarget() {
  const el = document.createElement('button'); el.id = 'tour-target'; document.body.appendChild(el)
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ height: 30 } as DOMRect)
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); setActivePinia(createPinia()); localStorage.clear(); active = false
  driverMock.mockImplementation(config => ({
    drive: () => { active = true }, isActive: () => active, moveNext,
    destroy: () => { active = false; destroy(); config.onDestroyed() },
  }))
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.useRealTimers(); document.body.innerHTML = '' })

describe('onboarding belongs to the workspace lifetime', () => {
  it('cancels waiting for an element when the shell leaves', async () => {
    start()
    const pending = tour.startTour(); await nextTick()
    wrapper!.unmount(); wrapper = undefined
    await vi.runAllTimersAsync(); await pending
    expect(driverMock).not.toHaveBeenCalled()
    expect(useOnboardingStore().getDriverInstance()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('destroys the active tour and cannot advance after unmount', async () => {
    addTarget(); start(); await tour.startTour()
    expect(driverMock).toHaveBeenCalledOnce()
    expect(active).toBe(true)
    const advance = tour.nextStep(300)
    wrapper!.unmount(); wrapper = undefined
    await vi.runAllTimersAsync(); await advance
    expect(destroy).toHaveBeenCalledOnce()
    expect(moveNext).not.toHaveBeenCalled()
    expect(useOnboardingStore().getDriverInstance()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    start(); await tour.startTour()
    expect(driverMock).toHaveBeenCalledTimes(2)
    expect(active).toBe(true)
  })

  it('a replay supersedes a pending start without duplicate drivers', async () => {
    start()
    const old = tour.startTour(); await nextTick()
    const current = tour.startTour(); await nextTick()
    addTarget(); await vi.advanceTimersByTimeAsync(200)
    await Promise.all([old, current])
    expect(driverMock).toHaveBeenCalledOnce()
    expect(active).toBe(true)
  })
})
