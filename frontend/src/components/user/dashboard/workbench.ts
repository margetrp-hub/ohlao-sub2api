import type { UsageLog } from '@/types'
import type { UserDashboardStats } from '@/api/usage'

export function recentModelSessions(logs: UsageLog[], limit = 4) {
  const seen = new Set<string>()
  return [...logs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).filter(log => {
    if (!log.model.trim()) return false
    const key = JSON.stringify([log.model, log.group_id])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, limit)
}

export function isNewWorkbenchUser(stats: Pick<UserDashboardStats, 'total_requests' | 'total_api_keys'>, historyLoaded: boolean, logs: UsageLog[]) {
  return historyLoaded && stats.total_requests === 0 && stats.total_api_keys === 0 && logs.length === 0
}

export function continuationRoute(log: Pick<UsageLog, 'model' | 'group_id'>) {
  return { path: '/keys/connect', query: { model: log.model, ...(log.group_id != null ? { group: String(log.group_id) } : {}) } }
}
