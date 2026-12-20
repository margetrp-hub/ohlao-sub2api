<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panelRef"
      data-floating-menu-panel="true"
      :role="role"
      :class="['floating-menu-panel', menuClass]"
      :style="panelStyle"
      @click.stop
    >
      <slot />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

type AnchorTarget = HTMLElement | null | (() => HTMLElement | null)

const props = withDefaults(
  defineProps<{
    open: boolean
    anchor: AnchorTarget
    align?: 'left' | 'right'
    placement?: 'auto' | 'bottom' | 'top'
    offset?: number
    zIndex?: number
    role?: string
    menuClass?: string
  }>(),
  {
    align: 'right',
    placement: 'auto',
    offset: 6,
    zIndex: 100000040,
    role: 'menu',
    menuClass: '',
  }
)

const emit = defineEmits<{
  close: []
}>()

const VIEWPORT_MARGIN = 8
const panelRef = ref<HTMLElement | null>(null)
const coords = ref<{ top: number; left: number; maxHeight: number; ready: boolean }>({
  top: 0,
  left: 0,
  maxHeight: 360,
  ready: false,
})

let rafId: number | null = null
let ignoreCurrentClick = false

const panelStyle = computed(() => ({
  position: 'fixed' as const,
  top: `${coords.value.top}px`,
  left: `${coords.value.left}px`,
  maxHeight: `${coords.value.maxHeight}px`,
  zIndex: props.zIndex,
  visibility: coords.value.ready ? ('visible' as const) : ('hidden' as const),
}))

function resolveAnchor(): HTMLElement | null {
  return typeof props.anchor === 'function' ? props.anchor() : props.anchor
}

function computePosition() {
  if (typeof window === 'undefined' || !props.open) return
  const anchorEl = resolveAnchor()
  const panelEl = panelRef.value
  if (!panelEl) return
  if (!anchorEl) {
    coords.value = { ...coords.value, ready: true }
    return
  }

  const anchorRect = anchorEl.getBoundingClientRect()
  const vw = window.innerWidth || 1280
  const vh = window.innerHeight || 800

  // If anchor was scrolled completely out of the viewport, dismiss cleanly.
  if (
    anchorRect.width > 0 &&
    anchorRect.height > 0 &&
    (anchorRect.bottom < 0 || anchorRect.top > vh || anchorRect.right < 0 || anchorRect.left > vw)
  ) {
    emit('close')
    return
  }

  const panelRect = panelEl.getBoundingClientRect()
  const panelWidth = panelRect.width || panelEl.offsetWidth || 192
  const naturalHeight = Math.min(panelEl.scrollHeight || panelRect.height || 220, vh - VIEWPORT_MARGIN * 2)

  const spaceBelow = Math.max(0, vh - anchorRect.bottom - props.offset - VIEWPORT_MARGIN)
  const spaceAbove = Math.max(0, anchorRect.top - props.offset - VIEWPORT_MARGIN)

  const shouldFlipUp =
    props.placement === 'top' ||
    (props.placement === 'auto' && naturalHeight > spaceBelow && spaceAbove > spaceBelow)

  let top: number
  let maxHeight: number
  if (shouldFlipUp) {
    maxHeight = Math.max(120, Math.min(vh - VIEWPORT_MARGIN * 2, spaceAbove))
    const usedHeight = Math.min(naturalHeight, maxHeight)
    top = Math.max(VIEWPORT_MARGIN, anchorRect.top - props.offset - usedHeight)
  } else {
    maxHeight = Math.max(120, Math.min(vh - VIEWPORT_MARGIN * 2, spaceBelow || vh - VIEWPORT_MARGIN * 2))
    top = Math.min(
      anchorRect.bottom + props.offset,
      Math.max(VIEWPORT_MARGIN, vh - VIEWPORT_MARGIN - Math.min(naturalHeight, maxHeight))
    )
  }

  let left = props.align === 'right' ? anchorRect.right - panelWidth : anchorRect.left
  left = Math.max(VIEWPORT_MARGIN, Math.min(left, Math.max(VIEWPORT_MARGIN, vw - panelWidth - VIEWPORT_MARGIN)))

  coords.value = {
    top: Math.round(top),
    left: Math.round(left),
    maxHeight: Math.round(maxHeight),
    ready: true,
  }
}

function schedulePosition() {
  if (typeof window === 'undefined') return
  if (rafId !== null) window.cancelAnimationFrame(rafId)
  rafId = window.requestAnimationFrame(() => {
    rafId = null
    computePosition()
  })
}

function isInsideMenuOrAnchor(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false
  if (panelRef.value?.contains(target)) return true
  const anchorEl = resolveAnchor()
  if (anchorEl?.contains(target)) return true
  return false
}

function handleOutsidePointerDown(event: PointerEvent) {
  if (!props.open) return
  if (isInsideMenuOrAnchor(event.target)) return
  emit('close')
}

function handleOutsideClick(event: MouseEvent) {
  if (!props.open || ignoreCurrentClick) return
  if (isInsideMenuOrAnchor(event.target)) return
  emit('close')
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    resolveAnchor()?.focus?.()
  }
}

function handleScroll(event: Event) {
  if (!props.open) return
  const target = event.target
  if (target instanceof Node && panelRef.value?.contains(target)) return
  schedulePosition()
}

function attachListeners() {
  if (typeof window === 'undefined') return
  document.addEventListener('pointerdown', handleOutsidePointerDown, true)
  document.addEventListener('click', handleOutsideClick, false)
  document.addEventListener('keydown', handleKeydown, true)
  window.addEventListener('resize', schedulePosition)
  window.addEventListener('scroll', handleScroll, true)
}

function detachListeners() {
  if (typeof window === 'undefined') return
  document.removeEventListener('pointerdown', handleOutsidePointerDown, true)
  document.removeEventListener('click', handleOutsideClick, false)
  document.removeEventListener('keydown', handleKeydown, true)
  window.removeEventListener('resize', schedulePosition)
  window.removeEventListener('scroll', handleScroll, true)
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId)
    rafId = null
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      coords.value = { ...coords.value, ready: false }
      ignoreCurrentClick = true
      attachListeners()
      await nextTick()
      computePosition()
      queueMicrotask(() => {
        ignoreCurrentClick = false
      })
    } else {
      detachListeners()
      coords.value = { ...coords.value, ready: false }
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  detachListeners()
})
</script>
