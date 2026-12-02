import { beforeEach, describe, expect, it, vi } from 'vitest'
import { create, update } from '../keys'

const { post, put } = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn() }))
vi.mock('../client', () => ({ apiClient: { post, put } }))

describe('API key fallback configuration wire contract', () => {
  beforeEach(() => {
    post.mockReset().mockResolvedValue({ data: { id: 1 } })
    put.mockReset().mockResolvedValue({ data: { id: 1 } })
  })

  it('keeps legacy create callers opt-in and preserves explicit false and an empty candidate list', async () => {
    await create('Legacy', 71)
    expect(post).toHaveBeenLastCalledWith('/keys', { name: 'Legacy', group_id: 71 })
    await create('Manual', 71, undefined, undefined, undefined, undefined, undefined, undefined, {
      group_fallback_enabled: false, fallback_group_ids: [],
    })
    expect(post).toHaveBeenLastCalledWith('/keys', {
      name: 'Manual', group_id: 71, group_fallback_enabled: false, fallback_group_ids: [],
    })
  })

  it('sends the primary group independently of the opted-in candidate set', async () => {
    await create('Automatic', 71, undefined, undefined, undefined, undefined, undefined, undefined, {
      group_fallback_enabled: true, fallback_group_ids: [72, 73],
    })
    expect(post).toHaveBeenCalledWith('/keys', {
      name: 'Automatic', group_id: 71, group_fallback_enabled: true, fallback_group_ids: [72, 73],
    })
  })

  it('omits candidates when only disabling, and sends an explicit empty list when clearing them', async () => {
    await update(1, { group_fallback_enabled: false })
    expect(put).toHaveBeenLastCalledWith('/keys/1', { group_fallback_enabled: false })
    await update(1, { group_id: 81, group_fallback_enabled: false, fallback_group_ids: [] })
    expect(put).toHaveBeenLastCalledWith('/keys/1', {
      group_id: 81, group_fallback_enabled: false, fallback_group_ids: [],
    })
  })
})
