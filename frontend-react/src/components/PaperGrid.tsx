/**
 * PaperGrid — interactive editorial grid background, 1:1 mirror of Vue ui/public/PaperGrid.vue.
 */
import { useEffect, useRef } from 'react'
import { ambientCells, mountPaperGrid } from '@/lib/paperGridMotion'
import { SITE_DEFAULTS } from '@/config/brand'

export function PaperGrid({
  interactive = true,
  brand = SITE_DEFAULTS.brandName,
}: {
  interactive?: boolean
  brand?: string
}) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const motionRef = useRef<ReturnType<typeof mountPaperGrid> | null>(null)

  useEffect(() => {
    if (rootRef.current && surfaceRef.current && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      motionRef.current = mountPaperGrid(rootRef.current, surfaceRef.current, interactive)
    }
    return () => {
      motionRef.current?.destroy()
      motionRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    motionRef.current?.setInteractive(interactive)
  }, [interactive])

  return (
    <div ref={rootRef} className="oh-paper-grid" aria-hidden="true">
      <div className="oh-paper-glow" />
      <div className="oh-paper-ambient">
        {ambientCells.map((cell, i) => (
          <i
            key={i}
            style={
              {
                left: cell.left,
                right: cell.right,
                top: cell.top,
                '--phase': cell.phase,
                '--period': cell.period,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div ref={surfaceRef} className="oh-paper-cells" />
      <span className="oh-paper-corner corner-tl">＋</span>
      <span className="oh-paper-corner corner-tr">＋</span>
      <span className="oh-paper-corner corner-bl">＋ {brand}</span>
      <span className="oh-paper-corner corner-br">＋</span>
    </div>
  )
}
