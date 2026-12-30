/**
 * PearlLiquidLens — True Apple iOS 26 Liquid Glass optical lensing layer.
 *
 * Active on floating control chrome (sidebar, floating header, popovers, docks)
 * in Liquid Glass + Clear (`清透`) mode on Chromium/Edge engines:
 * - Isotropic convex optical magnification (`zoom`, equal X/Y focal power with
 *   zero aspect-ratio stretching on wide bars or tall rails) so the wallpaper and
 *   scrolled page content genuinely magnify through the glass.
 * - Steep curved squircle bevel refraction along the outer rim (bending straight
 *   lines, mountain ridges, and fluid edges like thick liquid crystal).
 * - Single-pass color-faithful `<feDisplacementMap>` (zero premultiplied-alpha
 *   3x RGB channel blowup, preserving true neutral glass color).
 * - Procedural opposing-corner Fresnel specular catchlight rim.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { useAppearanceStore } from '@/stores/appearance'

export interface PearlLiquidLensProps {
  /** Rim bevel width ratio (0.1..1, default 0.52). */
  depth?: number
  /** Bevel curvature refraction intensity (0.2..1.6, default 1.1). */
  bend?: number
  /** Kept for API compatibility; single-pass optical lens avoids 3x RGB blowup. */
  dispersion?: number
  /** Isotropic convex optical magnification factor (1.0..1.35, default 1.16). */
  zoom?: number
  /** Allow mounting even outside `clear` (default false: Clear mode only). */
  alwaysInLiquid?: boolean
}

interface LensMapResult {
  xyUrl: string
  rimUrl: string
  scale: number
}

const LENS_CACHE = new Map<string, LensMapResult>()
const MAX_CACHE = 48

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n
}

function buildIsotropicLensMaps(opts: {
  width: number
  height: number
  radius: number
  dark: boolean
  depth: number
  bend: number
  zoom: number
}): LensMapResult | null {
  const { width, height, dark } = opts
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 8 || height < 8) return null

  const radius = clamp(opts.radius, 0, Math.min(width, height) / 2)
  const depth = clamp(opts.depth, 0.1, 1)
  const bend = clamp(opts.bend, 0.2, 1.8)
  const zoom = clamp(opts.zoom, 1, 1.38)

  const maxDim = 256
  const dpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) ? Math.min(window.devicePixelRatio, 2) : 1
  const ratio = Math.min(dpr, maxDim / width, maxDim / height)
  const w = Math.max(4, Math.round(width * ratio))
  const h = Math.max(4, Math.round(height * ratio))

  const key = `${w}x${h}|r${Math.round(radius)}|d${Math.round(depth * 100)}|b${Math.round(bend * 100)}|z${Math.round(zoom * 100)}|k${dark ? 1 : 0}`
  const cached = LENS_CACHE.get(key)
  if (cached) return cached

  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Bevel rim width in CSS pixels (scales naturally from compact pills up to panels)
  const minSide = Math.min(width, height)
  const rimCss = clamp(minSide * (0.14 + depth * 0.24), 8, 28)
  const bevelMaxDispCss = clamp(rimCss * (0.58 + bend * 0.42), 8, 34)

  // Isotropic magnification: sample closer to center by (1 - 1/zoom), softly saturated
  // on very wide/tall bars so text/images never tear at extreme ends.
  const magFactor = zoom > 1.001 ? 1 - 1 / zoom : 0
  const maxMagDispCss = magFactor > 0 ? clamp(minSide * 0.26 * magFactor * 4.5, 4, 24) : 0

  // Maximum physical CSS-pixel displacement encoded into [-1, +1] of the RG map.
  // SVG feDisplacementMap shifts by `scale * (channel/255 - 0.5)`, so scale = reach * 2.
  const reachCss = Math.max(12, Math.round((bevelMaxDispCss + maxMagDispCss * 0.75) * 10) / 10)
  const invReach = 1 / reachCss

  const xyImg = ctx.createImageData(w, h)
  const rimImg = ctx.createImageData(w, h)
  const xy = xyImg.data
  const rm = rimImg.data

  // Fill RG map with neutral 128 (zero displacement)
  for (let i = 0; i < xy.length; i += 4) {
    xy[i] = 128
    xy[i + 1] = 128
    xy[i + 2] = 128
    xy[i + 3] = 255
  }

  const halfW = width * 0.5
  const halfH = height * 0.5
  const invRatio = 1 / ratio
  const rimHighlightCss = 1.65
  const shine = dark ? 0.46 : 0.82

  for (let y = 0; y < h; y++) {
    const pyCss = (y + 0.5) * invRatio - halfH
    const qy = Math.abs(pyCss) - halfH + radius
    const signY = pyCss < 0 ? -1 : pyCss > 0 ? 1 : 0

    for (let x = 0; x < w; x++) {
      const pxCss = (x + 0.5) * invRatio - halfW
      const qx = Math.abs(pxCss) - halfW + radius
      const ox = qx > 0 ? qx : 0
      const oy = qy > 0 ? qy : 0
      const len = ox === 0 && oy === 0 ? 0 : Math.hypot(ox, oy)
      // Signed distance to rounded rectangle boundary in CSS pixels (negative inside)
      const dist = len + (qx > qy ? (qx < 0 ? qx : 0) : (qy < 0 ? qy : 0)) - radius
      if (dist > 0.75) continue

      const signX = pxCss < 0 ? -1 : pxCss > 0 ? 1 : 0
      const nx = (len > 0 ? ox / len : qx > qy ? 1 : 0) * signX
      const ny = (len > 0 ? oy / len : qx > qy ? 0 : 1) * signY

      const dIn = -dist
      let dispX = 0
      let dispY = 0

      // 1. Isotropic interior convex magnification (pulls background sample toward center)
      if (magFactor > 0 && dIn > 0) {
        const edgeFade = clamp(dIn / (rimCss * 0.45), 0, 1)
        const rawX = -pxCss * magFactor
        const rawY = -pyCss * magFactor
        // Soft hyperbolic saturation preserves exact isotropic 1:1 center magnification
        // while keeping long headers/sidebars smooth near far corners.
        dispX += maxMagDispCss * Math.tanh(rawX / maxMagDispCss) * edgeFade
        dispY += maxMagDispCss * Math.tanh(rawY / maxMagDispCss) * edgeFade
      }

      // 2. Curved Apple iOS 26 squircle edge refraction bevel (pulls inward along normal)
      if (dIn >= 0 && dIn < rimCss) {
        const t = 1 - dIn / rimCss // 1 at outer border -> 0 at bevel inner edge
        // Smooth convex dome derivative curve (steep glassy curl at rim)
        const profile = t * t * (2.2 - 1.2 * t)
        dispX -= nx * bevelMaxDispCss * profile
        dispY -= ny * bevelMaxDispCss * profile
      }

      const idx = (y * w + x) * 4
      if (dispX !== 0) {
        xy[idx] = Math.round(128 + 127 * clamp(dispX * invReach, -1, 1))
      }
      if (dispY !== 0) {
        xy[idx + 1] = Math.round(128 + 127 * clamp(dispY * invReach, -1, 1))
      }

      // 3. Opposing-corner diagonal Fresnel specular rim catchlight
      if (dIn >= -0.4 && dIn <= rimHighlightCss * 1.8) {
        const diag = Math.abs(nx + ny) // peaks at top-left & bottom-right corners
        const along = Math.max(0, dIn) / (rimHighlightCss * Math.sqrt(Math.max(1, diag)))
        const cover = clamp(dIn + 0.45, 0, 1)
        const specAlpha =
          along < 1 ? shine * Math.pow(Math.min(1, diag), 1.45) * (1 - Math.pow(along, 1.5)) * cover : 0
        const hairline = dIn <= 0.85 ? (dark ? 0.18 : 0.14) * cover : 0
        const alpha = Math.min(1, specAlpha + hairline)
        if (alpha > 0.005) {
          const wMix = specAlpha / alpha
          const rC = Math.round(255 * wMix + (dark ? 226 : 255) * (1 - wMix))
          const gC = Math.round(255 * wMix + (dark ? 236 : 255) * (1 - wMix))
          const bC = Math.round(255 * wMix + (dark ? 248 : 255) * (1 - wMix))
          rm[idx] = rC
          rm[idx + 1] = gC
          rm[idx + 2] = bC
          rm[idx + 3] = Math.round(alpha * 255)
        }
      }
    }
  }

  ctx.putImageData(xyImg, 0, 0)
  const xyUrl = canvas.toDataURL()
  ctx.putImageData(rimImg, 0, 0)
  const rimUrl = canvas.toDataURL()

  const result: LensMapResult = { xyUrl, rimUrl, scale: Math.round(reachCss * 20) / 10 }
  if (LENS_CACHE.size >= MAX_CACHE) {
    const firstKey = LENS_CACHE.keys().next().value
    if (firstKey !== undefined) LENS_CACHE.delete(firstKey)
  }
  LENS_CACHE.set(key, result)
  return result
}

export function PearlLiquidLens({
  depth = 0.52,
  bend = 1.1,
  zoom = 1.16,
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
    maps: LensMapResult | null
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
      if (rw === lastW && rh === lastH && radius === lastR && dark === lastDark) return
      lastW = rw
      lastH = rh
      lastR = radius
      lastDark = dark
      const maps = buildIsotropicLensMaps({
        width: box.width,
        height: box.height,
        radius,
        dark,
        depth,
        bend,
        zoom,
      })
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
                scale={state.maps.scale}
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
