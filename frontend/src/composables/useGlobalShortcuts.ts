import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Router } from 'vue-router'
import { isUndoHotkeyEvent } from '@ai-design-system/effects'

export interface GlobalShortcutsOptions {
  router: Router
  isAdmin: () => boolean
  onToggleCommandPalette: () => void
  onToggleShortcutsHelp: () => void
  onUndoLatest?: () => boolean
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}

function hasOpenModal(): boolean {
  if (typeof document === 'undefined') return false
  return Boolean(document.querySelector('[role="dialog"][data-state="open"], .pearl-cmd-dialog'))
}

function focusPageSearchInput(): boolean {
  if (typeof document === 'undefined') return false
  const main = document.getElementById('main-content') || document
  const selectors = [
    'input[data-search-input]',
    'input[type="search"]',
    'input[placeholder*="搜索"]',
    'input[placeholder*="搜"]',
    'input[placeholder*="Search" i]',
  ]
  for (const selector of selectors) {
    const candidates = main.querySelectorAll<HTMLInputElement>(selector)
    for (const input of candidates) {
      if (input.disabled || input.offsetParent === null) continue
      input.focus({ preventScroll: false })
      input.select()
      return true
    }
  }
  return false
}

export function useGlobalShortcuts(options: GlobalShortcutsOptions) {
  const pendingChord = ref<string | null>(null)
  let chordTimer: number | null = null

  function clearChord() {
    pendingChord.value = null
    if (chordTimer !== null) {
      window.clearTimeout(chordTimer)
      chordTimer = null
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return
    const key = event.key
    const lower = key.toLowerCase()

    // Cmd/Ctrl + K: toggle global command palette from anywhere
    if ((event.metaKey || event.ctrlKey) && !event.altKey && lower === 'k') {
      event.preventDefault()
      clearChord()
      options.onToggleCommandPalette()
      return
    }

    // Cmd/Ctrl + Z outside text inputs: undo latest undoable toast
    if (isUndoHotkeyEvent(event) && options.onUndoLatest?.()) {
      event.preventDefault()
      return
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (isEditableTarget(event.target) || hasOpenModal()) {
      clearChord()
      return
    }

    // Handle active 'g' chord second key
    if (pendingChord.value === 'g') {
      clearChord()
      const routes: Record<string, string> = {
        d: options.isAdmin() ? '/admin/dashboard' : '/dashboard',
        k: '/keys',
        u: options.isAdmin() ? '/admin/usage' : '/usage',
        m: '/model-plaza',
        p: '/purchase',
        o: options.isAdmin() ? '/admin/orders' : '/orders',
        r: '/redeem',
        s: '/monitor',
      }
      const target = routes[lower]
      if (target) {
        event.preventDefault()
        void options.router.push(target)
      }
      return
    }

    // '/' focuses page search input
    if (key === '/' && !event.shiftKey) {
      if (focusPageSearchInput()) {
        event.preventDefault()
      }
      return
    }

    // '?' opens shortcuts cheat sheet
    if (key === '?' || (key === '/' && event.shiftKey)) {
      event.preventDefault()
      options.onToggleShortcutsHelp()
      return
    }

    // 'g' begins navigation chord
    if (lower === 'g' && !event.shiftKey && !event.repeat) {
      pendingChord.value = 'g'
      chordTimer = window.setTimeout(clearChord, 1200)
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => {
    clearChord()
    window.removeEventListener('keydown', onKeydown)
  })

  return { pendingChord, clearChord }
}
