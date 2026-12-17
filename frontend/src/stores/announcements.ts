import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { announcementsAPI } from '@/api'
import type { UserAnnouncement } from '@/types'

const THROTTLE_MS = 20 * 60 * 1000

export const useAnnouncementStore = defineStore('announcements', () => {
  const announcements = ref<UserAnnouncement[]>([])
  const fetching = ref(false)
  const markingAll = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)
  const lastFetchTime = ref(0)
  const popupQueue = ref<UserAnnouncement[]>([])
  const currentPopup = ref<UserAnnouncement | null>(null)
  const activeAnnouncement = ref<UserAnnouncement | null>(null)
  const modalHostAvailable = ref(false)
  const readingIds = ref<number[]>([])
  const readFailedIds = ref<number[]>([])
  const loading = computed(() => fetching.value || markingAll.value)
  const unreadCount = computed(() => announcements.value.filter(item => !item.read_at).length)

  let shownPopupIds = new Set<number>()
  let confirmedReadAt = new Map<number, string>()
  let readRequests = new Map<number, Promise<boolean>>()
  let bulkRequest: Promise<void> | null = null
  let popupTimer: ReturnType<typeof setTimeout> | undefined
  let sessionGeneration = 0
  let fetchGeneration = 0

  async function fetchAnnouncements(force = false) {
    const now = Date.now()
    if (!force && lastFetchTime.value > 0 && now - lastFetchTime.value < THROTTLE_MS) return

    lastFetchTime.value = now
    const generation = ++fetchGeneration
    fetching.value = true
    error.value = null
    try {
      const all = await announcementsAPI.list(false)
      if (generation !== fetchGeneration) return
      // A fetch started before a successful read must not make that item unread again.
      announcements.value = all.slice(0, 20).map(item => {
        const readAt = confirmedReadAt.get(item.id)
        return readAt ? { ...item, read_at: readAt } : item
      })
      if (activeAnnouncement.value) {
        const refreshed = announcements.value.find(item => item.id === activeAnnouncement.value?.id)
        if (refreshed) activeAnnouncement.value = refreshed
      }
      loaded.value = true
      enqueueNewPopups()
    } catch (err) {
      if (generation !== fetchGeneration) return
      lastFetchTime.value = 0
      error.value = 'load_failed'
      console.error('Failed to fetch announcements:', err)
    } finally {
      if (generation === fetchGeneration) fetching.value = false
    }
  }

  function enqueueNewPopups() {
    const byId = new Map(announcements.value.map(item => [item.id, item]))
    popupQueue.value = popupQueue.value
      .map(item => byId.get(item.id))
      .filter((item): item is UserAnnouncement => Boolean(item && !item.read_at))
    for (const item of announcements.value) {
      if (item.notify_mode !== 'popup' || item.read_at || shownPopupIds.has(item.id)) continue
      if (!popupQueue.value.some(queued => queued.id === item.id)) popupQueue.value.push(item)
    }
    if (!currentPopup.value) showNextPopup()
  }

  function showNextPopup() {
    while (popupQueue.value.length > 0) {
      const next = popupQueue.value.shift()!
      if (next.read_at || confirmedReadAt.has(next.id)) continue
      currentPopup.value = next
      shownPopupIds.add(next.id)
      return
    }
    currentPopup.value = null
  }

  async function dismissPopup() {
    if (!currentPopup.value) return
    const id = currentPopup.value.id
    const session = sessionGeneration
    currentPopup.value = null
    // Failure leaves the announcement unread, with retry available in the announcement center.
    void markAsRead(id)
    clearTimeout(popupTimer)
    if (popupQueue.value.length > 0) {
      popupTimer = setTimeout(() => {
        if (session === sessionGeneration && !currentPopup.value) showNextPopup()
      }, 300)
    }
  }

  function setModalHostAvailable(available: boolean) {
    modalHostAvailable.value = available
  }

  function openAnnouncement(item: UserAnnouncement) {
    const latest = announcements.value.find(announcement => announcement.id === item.id) ?? item
    activeAnnouncement.value = latest
    if (!latest.read_at) {
      void markAsRead(latest.id)
    }
  }

  function closeAnnouncement() {
    activeAnnouncement.value = null
  }

  function submitRead(id: number): Promise<boolean> {
    const existing = readRequests.get(id)
    if (existing) return existing
    const session = sessionGeneration
    if (!readingIds.value.includes(id)) readingIds.value = [...readingIds.value, id]
    readFailedIds.value = readFailedIds.value.filter(itemId => itemId !== id)
    // 乐观更新：先即时标记为已读，失败时精确回滚
    const item = announcements.value.find(announcement => announcement.id === id)
    const prevReadAt = item?.read_at
    const prevPopupReadAt = currentPopup.value?.id === id ? currentPopup.value.read_at : undefined
    const prevActiveReadAt = activeAnnouncement.value?.id === id ? activeAnnouncement.value.read_at : undefined
    const optimisticReadAt = new Date().toISOString()
    if (item && !item.read_at) item.read_at = optimisticReadAt
    if (currentPopup.value?.id === id && !currentPopup.value.read_at) {
      currentPopup.value.read_at = optimisticReadAt
    }
    if (activeAnnouncement.value?.id === id && !activeAnnouncement.value.read_at) {
      activeAnnouncement.value.read_at = optimisticReadAt
    }

    const request: Promise<boolean> = announcementsAPI.markRead(id).then(() => {
      if (session !== sessionGeneration) return false
      const readAt = new Date().toISOString()
      confirmedReadAt.set(id, readAt)
      const latest = announcements.value.find(announcement => announcement.id === id)
      if (latest) latest.read_at = readAt
      if (currentPopup.value?.id === id) currentPopup.value.read_at = readAt
      if (activeAnnouncement.value?.id === id) activeAnnouncement.value.read_at = readAt
      popupQueue.value = popupQueue.value.filter(announcement => announcement.id !== id)
      readFailedIds.value = readFailedIds.value.filter(itemId => itemId !== id)
      return true
    }).catch((err) => {
      if (session === sessionGeneration) {
        const latest = announcements.value.find(announcement => announcement.id === id)
        if (latest && !confirmedReadAt.has(id)) latest.read_at = prevReadAt
        if (currentPopup.value?.id === id && prevPopupReadAt !== undefined && !confirmedReadAt.has(id)) {
          currentPopup.value.read_at = prevPopupReadAt
        }
        if (activeAnnouncement.value?.id === id && !confirmedReadAt.has(id)) {
          activeAnnouncement.value.read_at = prevActiveReadAt
        }
        if (!confirmedReadAt.has(id) && !readFailedIds.value.includes(id)) {
          readFailedIds.value = [...readFailedIds.value, id]
        }
      }
      throw err
    }).finally(() => {
      if (readRequests.get(id) === request) readRequests.delete(id)
      if (session === sessionGeneration) {
        readingIds.value = readingIds.value.filter(itemId => itemId !== id)
      }
    })
    readRequests.set(id, request)
    return request
  }

  async function markAsRead(id: number): Promise<boolean> {
    const session = sessionGeneration
    try {
      return await submitRead(id)
    } catch (err) {
      if (session === sessionGeneration) console.error('Failed to mark announcement as read:', err)
      return false
    }
  }

  async function markAllAsRead(): Promise<void> {
    if (bulkRequest) return bulkRequest
    const unread = announcements.value.filter(item => !item.read_at)
    if (!unread.length) return
    const session = sessionGeneration
    markingAll.value = true
    const request = (async () => {
      const results = await Promise.allSettled(unread.map(item => submitRead(item.id)))
      if (session !== sessionGeneration) return
      const failure = results.find(result => result.status === 'rejected')
      if (failure?.status === 'rejected') {
        console.error('Failed to mark all as read:', failure.reason)
        throw failure.reason
      }
    })()
    bulkRequest = request
    try {
      await request
    } finally {
      if (session === sessionGeneration && bulkRequest === request) {
        bulkRequest = null
        markingAll.value = false
      }
    }
  }

  function reset() {
    sessionGeneration++
    fetchGeneration++
    clearTimeout(popupTimer)
    popupTimer = undefined
    announcements.value = []
    lastFetchTime.value = 0
    shownPopupIds = new Set()
    confirmedReadAt = new Map()
    readRequests = new Map()
    bulkRequest = null
    popupQueue.value = []
    currentPopup.value = null
    activeAnnouncement.value = null
    readingIds.value = []
    readFailedIds.value = []
    fetching.value = false
    markingAll.value = false
    loaded.value = false
    error.value = null
  }

  return {
    announcements,
    loading,
    loaded,
    error,
    currentPopup,
    activeAnnouncement,
    modalHostAvailable,
    readingIds,
    readFailedIds,
    unreadCount,
    fetchAnnouncements,
    dismissPopup,
    setModalHostAvailable,
    openAnnouncement,
    closeAnnouncement,
    markAsRead,
    markAllAsRead,
    reset,
  }
})
