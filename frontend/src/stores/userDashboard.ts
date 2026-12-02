import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usageAPI, type UserDashboardStats } from '@/api/usage'

export const useUserDashboardStore = defineStore('user-dashboard', () => {
  const stats = ref<UserDashboardStats | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  let updatedAt = 0
  let generation = 0
  let pending: Promise<void> | null = null

  function reset() {
    generation++
    stats.value = null
    loading.value = failed.value = false
    updatedAt = 0
    pending = null
  }

  function load(force = false): Promise<void> {
    if (pending) return pending
    if (!force && stats.value && Date.now() - updatedAt < 30_000) return Promise.resolve()
    const current = generation
    loading.value = true
    failed.value = false
    pending = usageAPI.getDashboardStats().then(result => {
      if (current !== generation) return
      stats.value = result
      updatedAt = Date.now()
    }).catch(() => {
      if (current === generation) failed.value = true
    }).finally(() => {
      if (current === generation) { loading.value = false; pending = null }
    })
    return pending
  }
  return { stats, loading, failed, load, reset }
})
