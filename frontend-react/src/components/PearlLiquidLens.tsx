/**
 * PearlLiquidLens — Thin React 19 wrapper over CraftUI's `buildLiquidLensMaps`
 * (`@ai-design-system/effects@26.1230.4`).
 *
 * Mounts Apple iOS 26 isotropic convex optical magnification + squircle bevel
 * refraction + opposing-corner Fresnel specular rim on floating control chrome
 * (sidebar, header, floating islands, docks, appearance popover) in Liquid Glass
 * Clear (`清透`) mode on desktop Chromium/Edge engines.
 *
 * Performance optimizations:
 * - Skips SVG feDisplacementMap generation on coarse/mobile viewports (falls back
 *   to hardware-light CSS frosted glass + Fresnel rim).
 * - Quantizes dimensions to 8px buckets and shares an LRU map cache (max 32)
 *   across mounts/resizes with maxResolution=160 (~5.7x fewer canvas pixels).
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { buildLiquidLensMaps, type LiquidLensMaps } from '@ai-design-system/effects'
import { useAppearanceStore } from '@/stores/appearance'

const LENS_MAP_CACHE = new Map<string, LiquidLensMaps>()
const LENS_MAP_CACHE_MAX = 32

function getCachedLensMaps(
  width: number,
  height: number,
  radius: number,
  dark: boolean,
  depth: number,
  bend: number,
  zoom: number,
): LiquidLensMaps | null {
  const qw = Math.max(8, Math.round(width / 8) * 8)
  const qh = Math.max(8, Math.round(height / 8) * 8)
  const key = `${qw}x${qh}|r${radius}|d${dark ? 1 : 0}|${depth}|${bend}|${zoom}`
  const hit = LENS_MAP_CACHE.get(key)
  if (hit) {
    // Refresh LRU recency
    LENS_MAP_CACHE.delete(key)
    LENS_MAP_CACHE.set(key, hit)
    return hit
  }
  const maps = buildLiquidLensMaps({
    width: qw,
    height: qh,
    radius,
    dark,
    depth,
    bend,
    zoom,
    maxResolution: 160,
  })
  if (!maps) return null
  if (LENS_MAP_CACHE.size >= LENS_MAP_CACHE_MAX) {
    const oldest = LENS_MAP_CACHE.keys().next().value
    if (oldest) LENS_MAP_CACHE.delete(oldest)
  }
  LENS_MAP_CACHE.set(key, maps)
  return maps
}

export interface PearlLiquidLensProps {
  /** Rim bevel width ratio (0.1..1, default 0.44). */
  depth?: number
  /** Bevel curvature refraction intensity (0.2..1.5, default 1.08). */
  bend?: number
  /** Kept for API compatibility; single-pass optical lens avoids 3x RGB blowup. */
  dispersion?: number
  /** Isotropic convex optical magnification factor (1.0..1.5, default 1.36). */
  zoom?: number
  /** Allow mounting even outside `clear` (default false: Clear mode only). */
  alwaysInLiquid?: boolean
}

export function PearlLiquidLens({
  depth = 0.44,
  bend = 1.08,
  zoom = 1.36,
  alwaysInLiquid = false,
}: PearlLiquidLensProps) {
  const design = useAppearanceStore((s) => s.design)
  const palette = useAppearanceStore((s) => s.palette)
  const glassVariant = useAppearanceStore((s) => s.glassVariant)
  const mode = useAppearanceStore((s) => s.mode)

  const isLiquid = design === 'ios' || palette === 'liquid-glass'
  const active = isLiquid && (alwaysInLiquid || glassVariant === 'clear')
  const dark = mode === 'dark'

  const rawId = useId()
  const filterPrefix = `pearl-lens-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const lensRef = useRef<HTMLSpanElement | null>(null)
  const [state, setState] = useState<{
    maps: LiquidLensMaps | null
    width: number
    height: number
    version: number
  }>({ maps: null, width: 0, height: 0, version: 0 })

  useEffect(() => {
    if (!active) {
      setState((prev) => (prev.maps ? { ...prev, maps: null } : prev))
      return
    }
    if (typeof navigator === 'undefined' || !/Chrome|Chromium|Edg\//.test(navigator.userAgent)) {
      return
    }
    // Mobile/touch GPUs suffer heavy frame drops from SVG feDisplacementMap inside
    // backdrop-filter; keep pure CSS Fresnel glass on narrow/coarse viewports.
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(max-width: 767px), (pointer: coarse)').matches
    ) {
      setState((prev) => (prev.maps ? { ...prev, maps: null } : prev))
      return
    }
    const el = lensRef.current
    if (!el || typeof ResizeObserver === 'undefined') return

    let rafId = 0
    let lastW = 0
    let lastH = 0
    let lastR = -1
    let lastDark = !dark

    const measure = () => {
      rafId = 0
      const box = el.getBoundingClientRect()
      const rw = Math.round(box.width)
      const rh = Math.round(box.height)
      if (rw < 8 || rh < 8) return
      const radius = Math.round(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0)
      if (Math.abs(rw - lastW) <= 2 && Math.abs(rh - lastH) <= 2 && radius === lastR && dark === lastDark) {
        return
      }
      lastW = rw
      lastH = rh
      lastR = radius
      lastDark = dark
      const maps = getCachedLensMaps(box.width, box.height, radius, dark, depth, bend, zoom)
      setState((prev) => ({
        maps,
        width: box.width,
        height: box.height,
        version: prev.version + 1,
      }))
    }

    const schedule = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(measure)
    }

    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    rafId = requestAnimationFrame(measure)

    return () => {
      cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [active, dark, depth, bend, zoom])

  if (!active) return null

  const hasMap = Boolean(state.maps)
  const filterId = `${filterPrefix}-${state.version}`
  const scale = state.maps ? Math.round(state.maps.reach * 20) / 10 : 0

  return (
    <span
      ref={lensRef}
      aria-hidden="true"
      className="ui-lens pearl-liquid-lens"
      data-refraction={hasMap ? 'true' : undefined}
      data-rim={hasMap ? 'true' : undefined}
      style={
        hasMap && state.maps
          ? ({
              '--ui-refraction': `url(#${filterId})`,
              '--ui-lens-rim': `url("${state.maps.rimUrl}")`,
            } as CSSProperties)
          : undefined
      }
    >
      {hasMap && state.maps ? (
        <svg className="ui-lens-definition" width="0" height="0" focusable="false">
          <defs>
            <filter
              id={filterId}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={state.width}
              height={state.height}
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={state.maps.xyUrl}
                x="0"
                y="0"
                width={state.width}
                height={state.height}
                preserveAspectRatio="none"
                result="xy-map"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="xy-map"
                scale={scale}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      ) : null}
    </span>
  )
}
