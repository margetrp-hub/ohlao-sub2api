import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import Toast from '../Toast.vue'
import pearlToastSource from '@/ui/pearl/components/feedback/PearlToast.vue?raw'
import { useAppStore } from '@/stores/app'

vi.mock('@/api/admin/system', () => ({ checkUpdates: vi.fn() }))
vi.mock('@/api/auth', () => ({ getPublicSettings: vi.fn() }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: () => '关闭' }) }))

describe('Toast reading and dismissal', () => {
  let wrapper: VueWrapper
  let store: ReturnType<typeof useAppStore>

  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    store = useAppStore()
    wrapper = mount(Toast, { global: { stubs: { Teleport: true, Icon: true } } })
  })

  afterEach(() => {
    wrapper.unmount()
    store.$dispose()
    vi.useRealTimers()
  })

  const toast = (id: string) => wrapper.get(`[data-toast-id="${id}"]`)

  it('announces errors and informational messages with their own semantics', async () => {
    const error = store.showError('加载分组列表失败')
    const info = store.showInfo('已更新')
    await nextTick()
    expect(toast(error).attributes('role')).toBe('alert')
    expect(toast(error).attributes('aria-live')).toBe('assertive')
    expect(toast(error).text()).toContain('加载分组列表失败')
    expect(toast(info).attributes('role')).toBe('status')
    expect(toast(info).attributes('aria-live')).toBe('polite')
    await toast(error).get('button').trigger('click')
    expect(store.toasts.map(item => item.id)).toEqual([info])
  })

  it('pauses while reading, then dismisses after the remaining time', async () => {
    const id = store.showInfo('可暂停阅读的提示', 3000)
    await nextTick()
    vi.advanceTimersByTime(1000)
    await toast(id).trigger('pointerenter', { pointerType: 'mouse' })
    expect(toast(id).get('.toast-progress').attributes('style')).toContain('animation-play-state: paused')
    vi.advanceTimersByTime(5000)
    expect(store.toasts).toHaveLength(1)
    await toast(id).trigger('pointerleave', { pointerType: 'mouse' })
    expect(toast(id).get('.toast-progress').attributes('style')).toContain('animation-play-state: running')
    vi.advanceTimersByTime(1999)
    expect(store.toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)
  })

  it('keeps keyboard reading paused after the mouse leaves', async () => {
    const id = store.showInfo('鼠标与键盘重叠', 3000)
    await nextTick()
    vi.advanceTimersByTime(500)
    await toast(id).trigger('pointerenter', { pointerType: 'mouse' })
    await toast(id).get('button').trigger('focusin')
    await toast(id).trigger('pointerleave', { pointerType: 'mouse' })
    vi.advanceTimersByTime(6000)
    expect(store.toasts).toHaveLength(1)
    await toast(id).get('button').trigger('focusout', { relatedTarget: null })
    vi.advanceTimersByTime(2499)
    expect(store.toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)
  })

  it('keeps the countdown of each notification independent', async () => {
    const first = store.showInfo('正在阅读', 3000)
    const second = store.showSuccess('其他提示', 1500)
    await nextTick()
    await toast(first).trigger('pointerenter', { pointerType: 'mouse' })
    vi.advanceTimersByTime(1500)
    expect(store.toasts.map(item => item.id)).toEqual([first])
    expect(store.toasts.some(item => item.id === second)).toBe(false)
  })

  it('clears the pending timeout when manually dismissed', async () => {
    const id = store.showError('手动关闭', 5000)
    await nextTick()
    const close = toast(id).get('button')
    expect(close.attributes('aria-label')).toBe('关闭')
    expect(vi.getTimerCount()).toBe(1)
    await close.trigger('click')
    expect(store.toasts).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['clearAllToasts', 'reset'] as const)('%s cancels running and paused notifications', async (method) => {
    const id = store.showInfo('暂停', 3000)
    store.showError('运行中', 5000)
    await nextTick()
    await toast(id).trigger('pointerenter', { pointerType: 'mouse' })
    store[method]()
    expect(store.toasts).toHaveLength(0)
    expect(store.isToastPaused(id)).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not auto-dismiss persistent notifications', async () => {
    const id = store.showToast('warning', '保留到手动关闭')
    await nextTick()
    await toast(id).trigger('pointerenter', { pointerType: 'mouse' })
    await toast(id).trigger('pointerleave', { pointerType: 'mouse' })
    vi.advanceTimersByTime(60000)
    expect(store.toasts).toHaveLength(1)
    expect(toast(id).find('.toast-progress').exists()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not strand a paused timer when the host unmounts', async () => {
    const id = store.showInfo('切换挂载', 3000)
    await nextTick()
    vi.advanceTimersByTime(1000)
    await toast(id).trigger('pointerenter', { pointerType: 'mouse' })
    wrapper.unmount()
    vi.advanceTimersByTime(2000)
    expect(store.toasts).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start a sticky hover pause on touch input', async () => {
    const id = store.showInfo('触屏', 1000)
    await nextTick()
    await toast(id).trigger('pointerenter', { pointerType: 'touch' })
    vi.advanceTimersByTime(1000)
    expect(store.toasts).toHaveLength(0)
  })

  it('keeps the toast stack above modal dialogs and overlay pickers', () => {
    const match = pearlToastSource.match(/\.pearl-toast-stack\{[^}]*z-index:(\d+)/)
    expect(match).not.toBeNull()
    expect(Number(match![1])).toBeGreaterThan(100000200)
  })
})
