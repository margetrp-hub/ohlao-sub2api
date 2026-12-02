import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSettings, getWorkspaceSettings, updateSettings, getWebSearchEmulationConfig } from '../admin/settings'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('../client', () => ({ apiClient: api }))
beforeEach(() => { vi.clearAllMocks(); localStorage.setItem('auth_token', 'session-a') })

describe('concurrent admin settings reads', () => {
  it('shares workspace flags between the shell and account forms, then retries fresh', async () => {
    api.get.mockRejectedValueOnce(new Error('503'))
      .mockResolvedValue({ data: { account_quota_notify_enabled: true } })
    const failed = await Promise.allSettled([getWorkspaceSettings(), getWorkspaceSettings()])
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(failed.every(result => result.status === 'rejected')).toBe(true)
    const [shell, form] = await Promise.all([getWorkspaceSettings(), getWorkspaceSettings()])
    expect(shell.account_quota_notify_enabled).toBe(true)
    expect(form).toBe(shell)
    expect(api.get).toHaveBeenLastCalledWith('/admin/settings/workspace')
    expect(api.get).toHaveBeenCalledTimes(2)
    await getWorkspaceSettings()
    expect(api.get).toHaveBeenCalledTimes(3)
  })
  it('shares web search reads and releases a failed request for retry', async () => {
    api.get.mockRejectedValueOnce(new Error('503'))
      .mockResolvedValue({ data: { enabled: true, providers: [] } })
    const failed = await Promise.allSettled([getWebSearchEmulationConfig(), getWebSearchEmulationConfig()])
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(failed.every(result => result.status === 'rejected')).toBe(true)
    await expect(getWebSearchEmulationConfig()).resolves.toEqual({ enabled: true, providers: [] })
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('shares shell/dialog reads without retaining stale results', async () => {
    api.get.mockResolvedValue({ data: { payment_enabled: true } })
    const result = await Promise.all([getSettings(), getSettings(), getSettings()])
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(result.every(settings => settings.payment_enabled)).toBe(true)
    await getSettings()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('releases a failed request so the next read can retry', async () => {
    api.get.mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({ data: { payment_enabled: false } })
    const failed = await Promise.allSettled([getSettings(), getSettings()])
    expect(failed.every(result => result.status === 'rejected')).toBe(true)
    await expect(getSettings()).resolves.toEqual({ payment_enabled: false })
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('does not share a request across login identities or after a save', async () => {
    let finishOld!: (result: { data: object }) => void
    api.get.mockReturnValueOnce(new Promise(resolve => { finishOld = resolve }))
      .mockResolvedValue({ data: { payment_enabled: true } })
    const old = getSettings()
    localStorage.setItem('auth_token', 'session-b')
    await expect(getSettings()).resolves.toEqual({ payment_enabled: true })
    finishOld({ data: { payment_enabled: false } }); await old
    api.put.mockResolvedValue({ data: { payment_enabled: false } })
    await updateSettings({ payment_enabled: false })
    await getSettings()
    expect(api.get).toHaveBeenCalledTimes(3)
  })
})
