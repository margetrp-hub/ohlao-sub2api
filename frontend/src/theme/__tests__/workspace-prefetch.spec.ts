import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { prefetchWorkspaceRoute } from '../workspace-prefetch'

afterEach(() => { vi.restoreAllMocks(); delete (navigator as any).connection })
function setup() {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const component = { template: '<div />' }
  const load = vi.fn().mockResolvedValue(component)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/profile', component: load }] })
  const guard = vi.fn()
  router.beforeEach(guard)
  return { router, load, guard }
}
describe('workspace route intent', () => {
  it('shares simultaneous warmups without navigating or running auth guards', async () => {
    const { router, load, guard } = setup()
    await Promise.all([prefetchWorkspaceRoute(router, '/profile'), prefetchWorkspaceRoute(router, '/profile?tab=security')])
    await prefetchWorkspaceRoute(router, '/profile')
    expect(load).toHaveBeenCalledOnce()
    expect(guard).not.toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/')
  })
  it('allows a failed import to retry on later intent', async () => {
    const { router, load } = setup()
    load.mockRejectedValueOnce(new Error('offline'))
    await prefetchWorkspaceRoute(router, '/profile')
    await prefetchWorkspaceRoute(router, '/profile')
    expect(load).toHaveBeenCalledTimes(2)
  })
  it.each([{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }])('respects constrained connections %o', async connection => {
    const { router, load } = setup()
    Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
    await prefetchWorkspaceRoute(router, '/profile')
    expect(load).not.toHaveBeenCalled()
  })
  it('does not warm hidden pages or external destinations', async () => {
    const { router, load } = setup()
    await prefetchWorkspaceRoute(router, '//example.invalid/profile')
    await prefetchWorkspaceRoute(router, 'https://example.invalid/profile')
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await prefetchWorkspaceRoute(router, '/profile')
    expect(load).not.toHaveBeenCalled()
  })
})
