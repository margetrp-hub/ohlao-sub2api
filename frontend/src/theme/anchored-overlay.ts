export type AnchoredOverlayPlacement = 'top' | 'bottom'

export interface AnchoredOverlayPosition {
  top: number
  left: number
  width: number
  placement: AnchoredOverlayPlacement
}

export interface AnchoredOverlayInput {
  trigger: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left' | 'width'>
  panelWidth: number
  panelHeight: number
  viewportWidth: number
  viewportHeight: number
  gap?: number
  viewportPadding?: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

export function calculateAnchoredOverlayPosition(input: AnchoredOverlayInput): AnchoredOverlayPosition {
  const gap = input.gap ?? 8
  const viewportPadding = input.viewportPadding ?? 12
  const width = Math.min(input.panelWidth, Math.max(0, input.viewportWidth - viewportPadding * 2))
  const availableBelow = input.viewportHeight - input.trigger.bottom - viewportPadding
  const availableAbove = input.trigger.top - viewportPadding
  const placement: AnchoredOverlayPlacement =
    availableBelow >= input.panelHeight || availableBelow >= availableAbove ? 'bottom' : 'top'
  const preferredTop = placement === 'bottom'
    ? input.trigger.bottom + gap
    : input.trigger.top - input.panelHeight - gap

  return {
    top: clamp(preferredTop, viewportPadding, input.viewportHeight - input.panelHeight - viewportPadding),
    left: clamp(input.trigger.left, viewportPadding, input.viewportWidth - width - viewportPadding),
    width,
    placement
  }
}
