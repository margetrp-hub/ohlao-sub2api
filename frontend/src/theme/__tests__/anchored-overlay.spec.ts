import { describe, expect, it } from 'vitest'
import { calculateAnchoredOverlayPosition } from '../anchored-overlay'

const trigger = { top: 100, right: 220, bottom: 140, left: 100, width: 120 }

describe('calculateAnchoredOverlayPosition', () => {
  it('opens below when enough space is available', () => {
    expect(calculateAnchoredOverlayPosition({
      trigger,
      panelWidth: 320,
      panelHeight: 260,
      viewportWidth: 1024,
      viewportHeight: 768
    })).toEqual({ top: 148, left: 100, width: 320, placement: 'bottom' })
  })

  it('flips above near the bottom of the viewport', () => {
    const result = calculateAnchoredOverlayPosition({
      trigger: { ...trigger, top: 650, bottom: 690 },
      panelWidth: 320,
      panelHeight: 260,
      viewportWidth: 1024,
      viewportHeight: 768
    })
    expect(result.placement).toBe('top')
    expect(result.top).toBe(382)
  })

  it('clamps horizontally on a narrow viewport', () => {
    const result = calculateAnchoredOverlayPosition({
      trigger: { ...trigger, left: 310, right: 390 },
      panelWidth: 320,
      panelHeight: 260,
      viewportWidth: 390,
      viewportHeight: 768
    })
    expect(result.left).toBe(58)
    expect(result.width).toBe(320)
  })

  it('shrinks to the viewport on very small screens', () => {
    const result = calculateAnchoredOverlayPosition({
      trigger,
      panelWidth: 320,
      panelHeight: 260,
      viewportWidth: 300,
      viewportHeight: 640
    })
    expect(result.left).toBe(12)
    expect(result.width).toBe(276)
  })
})
