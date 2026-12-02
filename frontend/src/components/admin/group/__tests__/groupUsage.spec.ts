import { effectScope } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useGroupUsageSummary } from '../useGroupUsageSummary'

const getUsageSummary = vi.hoisted(() => vi.fn())
vi.mock('@/api/admin', () => ({ adminAPI: { groups: { getUsageSummary } } }))

describe('group usage snapshots', () => {
  it('distinguishes initial failure, confirmed zero, missing group, stale refresh and recovery', async () => {
    const scope = effectScope()
    const state = scope.run(useGroupUsageSummary)!
    const zero = { group_id: 42, today_cost: 0, yesterday_cost: 0, total_cost: 0 }
    getUsageSummary.mockRejectedValueOnce(new Error('offline'))
    await state.load()
    expect(state.failed.value).toBe(true)
    expect(state.updatedAt.value).toBeUndefined()
    expect(state.rows.value.has(42)).toBe(false)
    getUsageSummary.mockResolvedValueOnce([zero])
    await state.load()
    const snapshot = state.updatedAt.value
    expect(snapshot).toBeInstanceOf(Date)
    expect(state.rows.value.get(42)?.today_cost).toBe(0)
    expect(state.rows.value.has(43)).toBe(false)
    getUsageSummary.mockRejectedValueOnce(new Error('offline'))
    await state.load()
    expect(state.failed.value).toBe(true)
    expect(state.updatedAt.value).toBe(snapshot)
    expect(state.rows.value.get(42)).toEqual(zero)
    getUsageSummary.mockResolvedValueOnce([{ ...zero, today_cost: 2 }])
    await Promise.all([state.load(), state.load()])
    expect(getUsageSummary).toHaveBeenCalledTimes(4)
    expect(state.failed.value).toBe(false)
    expect(state.rows.value.get(42)?.today_cost).toBe(2)
    scope.stop()
  })
})
