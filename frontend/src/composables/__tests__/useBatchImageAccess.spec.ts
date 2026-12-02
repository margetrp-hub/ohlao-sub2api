import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { useBatchImageAccess } from '../useBatchImageAccess'
const auth = reactive({ isAuthenticated: true, user: { id: 1, role: 'user' } })
const list = vi.fn()
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: (...args: unknown[]) => list(...args) } }))
let scope = effectScope()
afterEach(() => { scope.stop(); scope = effectScope(); list.mockReset() })

describe('navigation permission lifetime', () => {
  it('deduplicates mounts, ignores the previous account response and can retry a failure', async () => {
    let resolveOld!: (value: unknown) => void
    list.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    const access = scope.run(useBatchImageAccess)!
    scope.run(useBatchImageAccess)
    expect(list).toHaveBeenCalledTimes(1)
    auth.isAuthenticated = false
    expect(access.canUseBatchImage.value).toBe(false)
    auth.user = { id: 2, role: 'user' }
    list.mockRejectedValueOnce(new Error('offline'))
    auth.isAuthenticated = true
    await flushPromises()
    resolveOld({ items: [{ status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }], pages: 1 })
    await flushPromises()
    expect(access.canUseBatchImage.value).toBe(false)
    expect(access.batchImageAccessLoaded.value).toBe(false)
    list.mockResolvedValueOnce({ items: [], pages: 1 })
    await access.refreshBatchImageAccess()
    expect(access.batchImageAccessLoaded.value).toBe(true)
    expect(access.canUseBatchImage.value).toBe(false)
    scope.run(useBatchImageAccess)
    expect(list).toHaveBeenCalledTimes(3)
    list.mockResolvedValueOnce({ items: [{ status: 'active', group: { platform: 'gemini', allow_batch_image_generation: true } }], pages: 1 })
    await access.refreshBatchImageAccess(true)
    expect(access.canUseBatchImage.value).toBe(true)
  })
})
