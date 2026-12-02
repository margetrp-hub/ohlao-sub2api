import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAnnouncementStore } from '@/stores/announcements'
import type { UserAnnouncement } from '@/types'

const { list, markRead } = vi.hoisted(() => ({ list: vi.fn(), markRead: vi.fn() }))
vi.mock('@/api', () => ({ announcementsAPI: { list, markRead } }))

const notice = (id: number, popup = false): UserAnnouncement => ({
  id, title: `Notice ${id}`, content: 'Content', notify_mode: popup ? 'popup' : 'silent',
  created_at: '2026-11-09T00:00:00Z', updated_at: '2026-11-09T00:00:00Z',
})

function pending<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  markRead.mockResolvedValue({ message: 'ok' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('announcement list and read recovery', () => {
  it('distinguishes an initial failure from a successfully loaded empty list', async () => {
    const store = useAnnouncementStore()
    list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
    await store.fetchAnnouncements()
    expect(store.loaded).toBe(false)
    expect(store.error).toBe('load_failed')
    expect(store.loading).toBe(false)
    await store.fetchAnnouncements()
    expect(store.loaded).toBe(true)
    expect(store.error).toBeNull()
    expect(store.announcements).toEqual([])
  })

  it('retains existing announcements when a refresh fails and recovers on retry', async () => {
    const store = useAnnouncementStore()
    list.mockResolvedValueOnce([notice(1)]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([notice(2)])
    await store.fetchAnnouncements()
    await store.fetchAnnouncements(true)
    expect(store.loaded).toBe(true)
    expect(store.error).toBe('load_failed')
    expect(store.announcements.map(item => item.id)).toEqual([1])
    await store.fetchAnnouncements(true)
    expect(store.error).toBeNull()
    expect(store.announcements.map(item => item.id)).toEqual([2])
  })

  it('does not report a failed read as saved, and retries it successfully', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice(1)]
    markRead.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ message: 'ok' })
    expect(await store.markAsRead(1)).toBe(false)
    expect(store.unreadCount).toBe(1)
    expect(await store.markAsRead(1)).toBe(true)
    expect(store.unreadCount).toBe(0)
  })

  it('does not revert a successful read when an earlier list response arrives', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice(1)]
    const request = pending<UserAnnouncement[]>()
    list.mockReturnValueOnce(request.promise)
    const fetching = store.fetchAnnouncements(true)
    await store.markAsRead(1)
    request.resolve([notice(1)])
    await fetching
    expect(store.announcements[0].read_at).toBeTruthy()
    expect(store.unreadCount).toBe(0)
  })

  it('deduplicates a detail read and mark-all request for the same announcement', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice(1)]
    const response = pending<{ message: string }>()
    markRead.mockReturnValueOnce(response.promise)
    const detail = store.markAsRead(1)
    const all = store.markAllAsRead()
    expect(markRead).toHaveBeenCalledTimes(1)
    response.resolve({ message: 'ok' })
    await Promise.all([detail, all])
    expect(store.unreadCount).toBe(0)
  })

  it('keeps fetch loading active after mark-all completes', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice(1)]
    const response = pending<UserAnnouncement[]>()
    list.mockReturnValueOnce(response.promise)
    const fetching = store.fetchAnnouncements(true)
    await store.markAllAsRead()
    expect(store.loading).toBe(true)
    response.resolve([notice(1)])
    await fetching
    expect(store.loading).toBe(false)
    expect(store.unreadCount).toBe(0)
  })
})

describe('announcement session ownership', () => {
  it('does not mark a new user announcement read after an old request returns', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice(1)]
    const response = pending<{ message: string }>()
    markRead.mockReturnValueOnce(response.promise)
    const oldRead = store.markAsRead(1)
    store.reset()
    store.announcements = [notice(1)]
    response.resolve({ message: 'ok' })
    expect(await oldRead).toBe(false)
    expect(store.unreadCount).toBe(1)
    expect(store.loaded).toBe(false)
    expect(store.error).toBeNull()
  })

  it('does not let an old mark-all request stop the new session loading', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice(1)]
    const oldResponse = pending<{ message: string }>()
    const currentResponse = pending<UserAnnouncement[]>()
    markRead.mockReturnValueOnce(oldResponse.promise)
    const oldBulk = store.markAllAsRead()
    store.reset()
    list.mockReturnValueOnce(currentResponse.promise)
    const currentFetch = store.fetchAnnouncements()
    oldResponse.resolve({ message: 'ok' })
    await oldBulk
    expect(store.loading).toBe(true)
    currentResponse.resolve([notice(1)])
    await currentFetch
    expect(store.loading).toBe(false)
    expect(store.unreadCount).toBe(1)
  })

  it('keeps new session data when an old list request fails', async () => {
    const store = useAnnouncementStore()
    const oldResponse = pending<UserAnnouncement[]>()
    list.mockReturnValueOnce(oldResponse.promise).mockResolvedValueOnce([notice(2)])
    const oldFetch = store.fetchAnnouncements()
    store.reset()
    await store.fetchAnnouncements()
    oldResponse.reject(new Error('old session offline'))
    await oldFetch
    expect(store.announcements.map(item => item.id)).toEqual([2])
    expect(store.loaded).toBe(true)
    expect(store.error).toBeNull()
  })

  it('cancels an old popup timer instead of dismissing a new user popup', async () => {
    vi.useFakeTimers()
    const store = useAnnouncementStore()
    list.mockResolvedValueOnce([notice(1, true), notice(2, true)]).mockResolvedValueOnce([notice(3, true)])
    await store.fetchAnnouncements()
    expect(store.currentPopup?.id).toBe(1)
    await store.dismissPopup()
    store.reset()
    await store.fetchAnnouncements()
    expect(store.currentPopup?.id).toBe(3)
    await vi.advanceTimersByTimeAsync(300)
    expect(store.currentPopup?.id).toBe(3)
  })
})
