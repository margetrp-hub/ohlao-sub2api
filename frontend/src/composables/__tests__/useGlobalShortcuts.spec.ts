import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import type { Router } from 'vue-router'
import { useGlobalShortcuts } from '../useGlobalShortcuts'

describe('useGlobalShortcuts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function setup(opts?: { isAdmin?: boolean; onUndoLatest?: () => boolean }) {
    const push = vi.fn()
    const onToggleCommandPalette = vi.fn()
    const onToggleShortcutsHelp = vi.fn()
    const onUndoLatest = opts?.onUndoLatest ?? vi.fn(() => false)
    const Comp = defineComponent({
      setup() {
        return useGlobalShortcuts({
          router: { push } as unknown as Router,
          isAdmin: () => Boolean(opts?.isAdmin),
          onToggleCommandPalette,
          onToggleShortcutsHelp,
          onUndoLatest,
        })
      },
      template: '<div />',
    })
    const wrapper = mount(Comp)
    return { wrapper, push, onToggleCommandPalette, onToggleShortcutsHelp, onUndoLatest }
  }

  it('toggles command palette on Ctrl+K and shortcuts help on ?', () => {
    const { wrapper, onToggleCommandPalette, onToggleShortcutsHelp } = setup()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
    expect(onToggleCommandPalette).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' }))
    expect(onToggleShortcutsHelp).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('supports g-chords for navigation and ignores chords while typing in inputs', () => {
    const { wrapper, push } = setup({ isAdmin: false })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g' }))
    expect(wrapper.vm.pendingChord).toBe('g')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }))
    expect(push).toHaveBeenCalledWith('/keys')
    expect(wrapper.vm.pendingChord).toBeNull()

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    expect(wrapper.vm.pendingChord).toBeNull()
    wrapper.unmount()
  })

  it('triggers undoLatestToast on Ctrl+Z outside text inputs', () => {
    const onUndoLatest = vi.fn(() => true)
    const { wrapper } = setup({ onUndoLatest })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))
    expect(onUndoLatest).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
