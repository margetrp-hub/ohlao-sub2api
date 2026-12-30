/**
 * PearlLiquidBackdrop — Stationary full-bleed high-resolution studio backdrop
 * layer for Liquid Glass mode.
 *
 * Intentionally static (zero continuous GPU animation) so Chromium caches
 * backdrop-filter glass surfaces at ~0% idle GPU/CPU cost while preserving crisp
 * edge-to-edge coverage on both desktop and mobile viewports.
 */
import fluidUrl from '@/assets/wallpapers/fluid.webp'
import obsidianUrl from '@/assets/wallpapers/obsidian.webp'
import pastelUrl from '@/assets/wallpapers/pastel.webp'
import natureUrl from '@/assets/wallpapers/nature.webp'
import { useAppearanceStore, type LiquidBackdrop } from '@/stores/appearance'

const BACKDROP_SRC: Record<LiquidBackdrop, string> = {
  fluid: fluidUrl,
  obsidian: obsidianUrl,
  pastel: pastelUrl,
  nature: natureUrl,
}

export function PearlLiquidBackdrop({ hidden = false }: { hidden?: boolean }) {
  const design = useAppearanceStore((s) => s.design)
  const palette = useAppearanceStore((s) => s.palette)
  const liquidBackdrop = useAppearanceStore((s) => s.liquidBackdrop)

  const isLiquid = design === 'ios' || palette === 'liquid-glass'
  if (!isLiquid || hidden) return null

  const activeKey: LiquidBackdrop = BACKDROP_SRC[liquidBackdrop] ? liquidBackdrop : 'fluid'

  return (
    <div
      className="pearl-liquid-backdrop"
      data-backdrop={activeKey}
      aria-hidden="true"
    >
      <img
        key={activeKey}
        src={BACKDROP_SRC[activeKey]}
        alt=""
        decoding="async"
        className="pearl-lb-img is-visible"
      />
      <div className="pearl-lb-dimmer" />
    </div>
  )
}
