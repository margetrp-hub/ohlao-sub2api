import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../app'

describe('app store undo & action toast engine', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('commits onExpire only when timer finishes without undo', () => {
    const store = useAppStore()
    const onUndo = vi.fn()
    const onCommit = vi.fn()

    store.showUndoToast({
      message: 'Removed API key',
      duration: 5000,
      onUndo,
      onCommit,
    })

    expect(store.toasts).toHaveLength(1)
    expect(store.toasts[0].undoable).toBe(true)
    expect(store.toasts[0].action?.label).toBeTruthy()

    vi.advanceTimersByTime(5000)
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(onUndo).not.toHaveBeenCalled()
    expect(store.toasts).toHaveLength(0)
  })

  it('runs onUndo and skips onCommit when undone via triggerToastAction or undoLatestToast', () => {
    const store = useAppStore()
    const onUndo = vi.fn()
    const onCommit = vi.fn()

    store.showUndoToast({
      message: 'Removed API key',
      duration: 5000,
      onUndo,
      onCommit,
    })

    vi.advanceTimersByTime(2000)
    expect(store.undoLatestToast()).toBe(true)
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(store.toasts).toHaveLength(0)

    vi.advanceTimersByTime(5000)
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('pauses countdown on hover and resumes cleanly', () => {
    const store = useAppStore()
    const onCommit = vi.fn()

    const id = store.showUndoToast({
      message: 'Toggled status',
      duration: 4000,
      onUndo: vi.fn(),
      onCommit,
    })

    vi.advanceTimersByTime(2000)
    store.pauseToast(id, 'hover')
    vi.advanceTimersByTime(10000)
    expect(onCommit).not.toHaveBeenCalled()
    expect(store.toasts).toHaveLength(1)

    store.resumeToast(id, 'hover')
    vi.advanceTimersByTime(2000)
    expect(onCommit).toHaveBeenCalledTimes(1)
  })
})
