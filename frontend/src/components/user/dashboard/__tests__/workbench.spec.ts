import { describe, expect, it } from 'vitest'
import type { UsageLog } from '@/types'
import { continuationRoute, isNewWorkbenchUser, recentModelSessions } from '../workbench'
const log = (model: string, group: number | null, day: number) => ({ model, group_id: group, created_at: `2026-09-${String(day).padStart(2, '0')}T00:00:00Z` }) as UsageLog

describe('workbench continuation', () => {
  it('keeps the newest real model/group pair and preserves different groups', () => {
    const records = [log('model-a', 1, 10), log('model-b', 1, 12), log('model-a', 1, 15), log('model-a', 2, 14)]
    expect(recentModelSessions(records).map(item => [item.model, item.group_id])).toEqual([['model-a', 1], ['model-a', 2], ['model-b', 1]])
    expect(records[0].created_at).toContain('-10T')
  })
  it('excludes missing models and limits the first screen', () => {
    expect(recentModelSessions([log(' ', 1, 19), ...Array.from({ length: 8 }, (_, i) => log(`model-${i}`, 1, i + 1))])).toHaveLength(4)
  })
  it('passes model and group as router query values without inventing a group', () => {
    expect(continuationRoute(log('org/model & special', 42, 1))).toEqual({ path: '/keys/connect', query: { model: 'org/model & special', group: '42' } })
    expect(continuationRoute(log('model', null, 1)).query).toEqual({ model: 'model' })
  })
  it('only onboards a confirmed never-used account without keys', () => {
    const empty = { total_requests: 0, total_api_keys: 0 }
    expect(isNewWorkbenchUser(empty, true, [])).toBe(true)
    expect(isNewWorkbenchUser(empty, false, [])).toBe(false)
    expect(isNewWorkbenchUser({ ...empty, total_requests: 12 }, true, [])).toBe(false)
    expect(isNewWorkbenchUser({ ...empty, total_api_keys: 1 }, true, [])).toBe(false)
    expect(isNewWorkbenchUser(empty, true, [log('model', 1, 1)])).toBe(false)
  })
})
