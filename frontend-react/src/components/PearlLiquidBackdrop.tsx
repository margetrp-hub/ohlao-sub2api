/**
 * PearlLiquidBackdrop — Full-bleed high-resolution studio backdrop layer for Liquid Glass mode.
 *
 * Follows Apple HIG Materials guidance (never a flat dead solid color):
 * - `fluid`    : Large-scale iridescent fluid silk & diffusion gradient
 * - `obsidian` : Dark architectural chiaroscuro light-and-shadow abstract texture
 * - `pastel`   : Low-saturation Morandi pastel silk with gentle GPU ambient flow
 * - `nature`   : Grand alpine mountain lake landscape photography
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
  const ambientBreath = useAppearanceStore((s) => s.ambientBreath)

  const isLiquid = design === 'ios' || palette === 'liquid-glass'
  if (!isLiquid || hidden) return null

  const activeKey: LiquidBackdrop = BACKDROP_SRC[liquidBackdrop] ? liquidBackdrop : 'fluid'
  const shouldFlow = activeKey === 'pastel' && ambientBreath !== 'off'

  return (
    <div
      className={`pearl-liquid-backdrop${shouldFlow ? ' is-flowing' : ''}`}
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
