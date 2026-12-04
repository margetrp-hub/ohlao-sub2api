import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAdminSettingsStore } from '../adminSettings'

// adminSettings store 已改为单次请求 /admin/settings/workspace，payment_enabled 随工作区设置一起返回。
const mocks = vi.hoisted(() => ({ getWorkspaceSettings: vi.fn() }))
vi.mock('@/api', () => ({ adminAPI: { settings: { getWorkspaceSettings: mocks.getWorkspaceSettings } } }))
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
  mocks.getWorkspaceSettings.mockResolvedValue({
    ops_monitoring_enabled: true,
    payment_enabled: true,
    custom_menu_items: [{ id: 'custom', title: 'Custom' }]
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

describe('admin settings fetch retry', () => {
  it('retries a failed initial workspace settings request without forcing a refresh', async () => {
    mocks.getWorkspaceSettings.mockRejectedValueOnce(new Error('Temporarily unavailable'))
    const store = useAdminSettingsStore()
    await store.fetch()
    expect(store.loaded).toBe(false)
    expect(store.loading).toBe(false)
    await store.fetch()
    expect(mocks.getWorkspaceSettings).toHaveBeenCalledTimes(2)
    expect(store.loaded).toBe(true)
    expect(store.paymentEnabled).toBe(true)
    expect(store.customMenuItems).toEqual([{ id: 'custom', title: 'Custom' }])
  })

  it('keeps cached values visible when the initial request fails', async () => {
    localStorage.setItem('ops_monitoring_enabled_cached', 'false')
    localStorage.setItem('payment_enabled_cached', 'true')
    mocks.getWorkspaceSettings.mockRejectedValueOnce(new Error('Offline'))
    const store = useAdminSettingsStore()
    await store.fetch()
    expect(store.opsMonitoringEnabled).toBe(false)
    expect(store.paymentEnabled).toBe(true)
    expect(localStorage.getItem('payment_enabled_cached')).toBe('true')
  })

  it('still reuses successfully loaded settings', async () => {
    const store = useAdminSettingsStore()
    await store.fetch()
    await store.fetch()
    expect(mocks.getWorkspaceSettings).toHaveBeenCalledTimes(1)
  })
})
