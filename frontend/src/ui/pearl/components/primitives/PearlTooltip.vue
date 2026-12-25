<script lang="ts">
import {
  Comment,
  Teleport,
  Text,
  cloneVNode,
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  ref,
  watch,
  withDirectives,
  type Directive,
  type PropType,
  type VNode,
} from 'vue'

type TooltipSide = 'top' | 'right' | 'bottom' | 'left'
type TooltipAlign = 'start' | 'center' | 'end'

const COLLISION_PADDING = 10

function isRenderableVNode(vnode: VNode): boolean {
  if (vnode.type === Comment) return false
  if (vnode.type === Text) {
    return typeof vnode.children === 'string' && vnode.children.trim().length > 0
  }
  return true
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

function originForSide(side: TooltipSide): string {
  switch (side) {
    case 'bottom':
      return 'center top'
    case 'right':
      return 'left center'
    case 'left':
      return 'right center'
    case 'top':
    default:
      return 'center bottom'
  }
}

export default defineComponent({
  name: 'PearlTooltip',
  props: {
    text: {
      type: String,
      default: '',
    },
    side: {
      type: String as PropType<TooltipSide>,
      default: 'top',
    },
    align: {
      type: String as PropType<TooltipAlign>,
      default: 'center',
    },
    sideOffset: {
      type: Number,
      default: 8,
    },
    delay: {
      type: Number,
      default: 120,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
  },
  setup(props, { slots }) {
    const open = ref(false)
    const active = computed(() => !props.disabled && Boolean(props.text?.trim()))
    const resolvedSide = ref<TooltipSide>(props.side)
    const tipEl = ref<HTMLElement | null>(null)
    const pos = ref({ top: 0, left: 0 })
    const arrowOffset = ref<{ x: string; y: string }>({ x: '50%', y: '50%' })

    let anchorEl: HTMLElement | null = null
    let openTimer: number | null = null
    let pointerDownTimer: number | null = null
    let isPointerDown = false
    let positionListenersAttached = false

    function clearOpenTimer() {
      if (openTimer !== null) {
        window.clearTimeout(openTimer)
        openTimer = null
      }
    }

    function clearPointerDownTimer() {
      if (pointerDownTimer !== null) {
        window.clearTimeout(pointerDownTimer)
        pointerDownTimer = null
      }
    }

    function onGlobalPointerUp() {
      clearPointerDownTimer()
      pointerDownTimer = window.setTimeout(() => {
        isPointerDown = false
        pointerDownTimer = null
      }, 1)
    }

    function onPointerEnter(event: PointerEvent) {
      if (event.pointerType === 'touch' || !active.value) return
      clearOpenTimer()
      if (props.delay <= 0) {
        open.value = true
      } else {
        openTimer = window.setTimeout(() => {
          openTimer = null
          if (active.value) open.value = true
        }, props.delay)
      }
    }

    function onPointerLeave() {
      clearOpenTimer()
      open.value = false
    }

    function onPointerDown() {
      isPointerDown = true
      document.addEventListener('pointerup', onGlobalPointerUp, { once: true })
      clearOpenTimer()
      open.value = false
    }

    function onFocus() {
      if (!active.value || isPointerDown) return
      clearOpenTimer()
      open.value = true
    }

    function onBlur() {
      clearOpenTimer()
      open.value = false
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        clearOpenTimer()
        open.value = false
      }
    }

    function detachAnchorListeners(el: HTMLElement | null) {
      if (!el) return
      el.removeEventListener('pointerenter', onPointerEnter)
      el.removeEventListener('pointerleave', onPointerLeave)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', onBlur)
      el.removeEventListener('keydown', onKeyDown)
    }

    function attachAnchorListeners(el: HTMLElement | null) {
      if (!el) return
      el.addEventListener('pointerenter', onPointerEnter)
      el.addEventListener('pointerleave', onPointerLeave)
      el.addEventListener('pointerdown', onPointerDown)
      el.addEventListener('focus', onFocus)
      el.addEventListener('blur', onBlur)
      el.addEventListener('keydown', onKeyDown)
    }

    function setAnchorElement(next: unknown) {
      const nextEl = next instanceof HTMLElement ? next : null
      if (nextEl === anchorEl) return
      detachAnchorListeners(anchorEl)
      anchorEl = nextEl
      attachAnchorListeners(anchorEl)
    }

    function computeCoordsForSide(
      side: TooltipSide,
      anchorRect: DOMRect,
      tipWidth: number,
      tipHeight: number,
    ): { top: number; left: number } {
      const offset = props.sideOffset
      let left = 0
      let top = 0

      if (side === 'top' || side === 'bottom') {
        top = side === 'top' ? anchorRect.top - tipHeight - offset : anchorRect.bottom + offset
        if (props.align === 'start') {
          left = anchorRect.left
        } else if (props.align === 'end') {
          left = anchorRect.right - tipWidth
        } else {
          left = anchorRect.left + anchorRect.width / 2 - tipWidth / 2
        }
      } else {
        left = side === 'left' ? anchorRect.left - tipWidth - offset : anchorRect.right + offset
        if (props.align === 'start') {
          top = anchorRect.top
        } else if (props.align === 'end') {
          top = anchorRect.bottom - tipHeight
        } else {
          top = anchorRect.top + anchorRect.height / 2 - tipHeight / 2
        }
      }

      return { top, left }
    }

    function updatePosition() {
      if (!anchorEl || !open.value) return
      const anchorRect = anchorEl.getBoundingClientRect()
      const tipRect = tipEl.value?.getBoundingClientRect()
      const tipWidth = tipRect?.width ?? 0
      const tipHeight = tipRect?.height ?? 0
      const vw = typeof window !== 'undefined' ? window.innerWidth : 0
      const vh = typeof window !== 'undefined' ? window.innerHeight : 0
      const hasViewport = vw > 0 && vh > 0 && tipWidth > 0 && tipHeight > 0

      let side: TooltipSide = props.side
      let coords = computeCoordsForSide(side, anchorRect, tipWidth, tipHeight)

      if (hasViewport) {
        const offset = props.sideOffset
        if (side === 'top' && coords.top < COLLISION_PADDING && anchorRect.bottom + offset + tipHeight <= vh - COLLISION_PADDING) {
          side = 'bottom'
          coords = computeCoordsForSide(side, anchorRect, tipWidth, tipHeight)
        } else if (side === 'bottom' && coords.top + tipHeight > vh - COLLISION_PADDING && anchorRect.top - offset - tipHeight >= COLLISION_PADDING) {
          side = 'top'
          coords = computeCoordsForSide(side, anchorRect, tipWidth, tipHeight)
        } else if (side === 'left' && coords.left < COLLISION_PADDING && anchorRect.right + offset + tipWidth <= vw - COLLISION_PADDING) {
          side = 'right'
          coords = computeCoordsForSide(side, anchorRect, tipWidth, tipHeight)
        } else if (side === 'right' && coords.left + tipWidth > vw - COLLISION_PADDING && anchorRect.left - offset - tipWidth >= COLLISION_PADDING) {
          side = 'left'
          coords = computeCoordsForSide(side, anchorRect, tipWidth, tipHeight)
        }

        coords.left = clamp(coords.left, COLLISION_PADDING, vw - tipWidth - COLLISION_PADDING)
        coords.top = clamp(coords.top, COLLISION_PADDING, vh - tipHeight - COLLISION_PADDING)
      }

      resolvedSide.value = side
      pos.value = { top: Math.round(coords.top), left: Math.round(coords.left) }

      const anchorCenterX = anchorRect.left + anchorRect.width / 2
      const anchorCenterY = anchorRect.top + anchorRect.height / 2
      arrowOffset.value = {
        x: tipWidth > 0 ? `${clamp(anchorCenterX - coords.left, COLLISION_PADDING, tipWidth - COLLISION_PADDING)}px` : '50%',
        y: tipHeight > 0 ? `${clamp(anchorCenterY - coords.top, COLLISION_PADDING, tipHeight - COLLISION_PADDING)}px` : '50%',
      }
    }

    let scrollRafId: number | null = null
    let scrollDirty = false

    function cancelScrollFrame() {
      if (scrollRafId !== null) {
        cancelAnimationFrame(scrollRafId)
        scrollRafId = null
      }
      scrollDirty = false
    }

    function onScrollUpdatePosition() {
      if (!open.value) return
      if (scrollRafId !== null) {
        scrollDirty = true
        return
      }
      updatePosition()
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = null
        if (scrollDirty) {
          scrollDirty = false
          if (open.value) updatePosition()
        }
      })
    }

    function detachPositionListeners() {
      cancelScrollFrame()
      if (!positionListenersAttached) return
      window.removeEventListener('scroll', onScrollUpdatePosition, true)
      window.removeEventListener('resize', updatePosition)
      positionListenersAttached = false
    }

    function attachPositionListeners() {
      if (positionListenersAttached) return
      window.addEventListener('scroll', onScrollUpdatePosition, { capture: true, passive: true })
      window.addEventListener('resize', updatePosition, { passive: true })
      positionListenersAttached = true
    }

    watch(active, (ok) => {
      if (!ok) {
        clearOpenTimer()
        open.value = false
      }
    })

    watch(
      () => [props.side, props.align, props.sideOffset, props.text],
      async () => {
        if (open.value && active.value) {
          await nextTick()
          updatePosition()
        } else {
          resolvedSide.value = props.side
        }
      },
    )

    watch(open, async (isOpen) => {
      if (isOpen && active.value) {
        resolvedSide.value = props.side
        await nextTick()
        updatePosition()
        attachPositionListeners()
      } else {
        detachPositionListeners()
      }
    })

    onBeforeUnmount(() => {
      clearOpenTimer()
      clearPointerDownTimer()
      document.removeEventListener('pointerup', onGlobalPointerUp)
      detachPositionListeners()
      detachAnchorListeners(anchorEl)
      anchorEl = null
    })

    const anchorDirective: Directive = {
      mounted(el) {
        setAnchorElement(el)
      },
      updated(el) {
        setAnchorElement(el)
      },
      beforeUnmount(el) {
        if (el === anchorEl) {
          setAnchorElement(null)
        }
      },
    }

    const contentStyle = computed(() => ({
      position: 'relative' as const,
      '--reka-tooltip-content-transform-origin': originForSide(resolvedSide.value),
    }))

    const arrowStyle = computed(() => {
      switch (resolvedSide.value) {
        case 'bottom':
          return {
            position: 'absolute' as const,
            top: '-4px',
            left: arrowOffset.value.x,
            transform: 'translateX(-50%) rotate(180deg)',
          }
        case 'right':
          return {
            position: 'absolute' as const,
            left: '-6px',
            top: arrowOffset.value.y,
            transform: 'translateY(-50%) rotate(90deg)',
          }
        case 'left':
          return {
            position: 'absolute' as const,
            right: '-6px',
            top: arrowOffset.value.y,
            transform: 'translateY(-50%) rotate(-90deg)',
          }
        case 'top':
        default:
          return {
            position: 'absolute' as const,
            bottom: '-4px',
            left: arrowOffset.value.x,
            transform: 'translateX(-50%)',
          }
      }
    })

    return () => {
      const children = slots.default?.() ?? []
      let bound = false
      const renderedChildren = children.map((vnode) => {
        if (!bound && isRenderableVNode(vnode)) {
          bound = true
          return withDirectives(cloneVNode(vnode), [[anchorDirective]])
        }
        return vnode
      })

      const layer =
        active.value && open.value
          ? h(
              Teleport,
              { to: 'body' },
              h(
                'div',
                {
                  class: 'pearl-tooltip-layer',
                  style: {
                    position: 'fixed',
                    top: `${pos.value.top}px`,
                    left: `${pos.value.left}px`,
                    zIndex: 240,
                    pointerEvents: 'none',
                  },
                },
                h(
                  'div',
                  {
                    ref: tipEl,
                    class: 'pearl-ui pearl-tooltip',
                    role: 'tooltip',
                    'data-side': resolvedSide.value,
                    style: contentStyle.value,
                  },
                  [
                    h('span', props.text),
                    h(
                      'svg',
                      {
                        class: 'pearl-tooltip-arrow',
                        width: 9,
                        height: 5,
                        viewBox: '0 0 9 5',
                        'aria-hidden': 'true',
                        style: arrowStyle.value,
                      },
                      h('polygon', { points: '0,0 9,0 4.5,5' }),
                    ),
                  ],
                ),
              ),
            )
          : null

      return layer ? [...renderedChildren, layer] : renderedChildren
    }
  },
})
</script>
