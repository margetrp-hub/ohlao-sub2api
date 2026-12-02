import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import PearlNavigationProgress from '../PearlNavigationProgress.vue'
import { _resetNavigationLoadingInstance, useNavigationLoadingState } from '@/composables/useNavigationLoading'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
afterEach(() => { _resetNavigationLoadingInstance(); vi.useRealTimers() })

describe('Pearl navigation loading', () => {
  it('appears only for a real delayed navigation and never claims a numeric completion percentage', async () => {
    vi.useFakeTimers()
    const loading = useNavigationLoadingState()
    const wrapper = mount(PearlNavigationProgress)
    loading.startNavigation()
    await vi.advanceTimersByTimeAsync(99)
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const progress = wrapper.get('[role="progressbar"]')
    expect(progress.attributes('aria-label')).toBe('common.loading')
    expect(progress.attributes('aria-valuenow')).toBeUndefined()
    expect(progress.text()).not.toContain('%')
    loading.endNavigation()
    await nextTick()
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('does not appear for a quick route resolution', async () => {
    vi.useFakeTimers()
    const loading = useNavigationLoadingState()
    const wrapper = mount(PearlNavigationProgress)
    loading.startNavigation()
    await vi.advanceTimersByTimeAsync(30)
    loading.endNavigation()
    await vi.advanceTimersByTimeAsync(200)
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
  })
})
