/**
 * Shared Pearl chart aesthetics: refined desaturated palettes, fine-stroke orbital rings,
 * dynamic vertical pillar gradients, and JSDOM-safe fallbacks.
 */
import { color } from 'chart.js/helpers'

const PALETTE_SETS = {
  'liquid-glass': {
    light: ['#0b66e4', '#0891b2', '#6366f1', '#0d8a64', '#2563eb', '#7c3aed', '#0284c7', '#b86b08', '#d9384a', '#4f46e5', '#0f766e', '#0369a1'],
    dark: ['#38a3ff', '#22d3ee', '#818cf8', '#34d399', '#60a5fa', '#a78bfa', '#38bdf8', '#fbbf24', '#fb7185', '#c084fc', '#2dd4bf', '#93c5fd'],
  },
  'black-gold': {
    light: ['#8f6a20', '#2c745c', '#4b6891', '#b56840', '#7c5b9f', '#267582', '#ad7738', '#9c4c5b', '#527f71', '#6e5c87', '#3f6a8a', '#8c7442'],
    dark: ['#d6b879', '#76d9b2', '#8ec5ff', '#ecc38e', '#d0b8ee', '#91dce4', '#e3a58c', '#f3a6b6', '#9adabd', '#b698e6', '#7eb8d6', '#c9b180'],
  },
  'wasteland-industrial': {
    light: ['#c2550a', '#0f5f8a', '#15803d', '#64748b', '#b91c1c', '#b45309', '#1d4ed8', '#0e7490', '#4338ca', '#4d7c0f', '#9a3412', '#334155'],
    dark: ['#f59e0b', '#38bdf8', '#4ade80', '#94a3b8', '#f87171', '#fbbf24', '#60a5fa', '#22d3ee', '#818cf8', '#a3e635', '#fb923c', '#cbd5e1'],
  },
  'neutral-black': {
    light: ['#18181b', '#52525b', '#2563eb', '#0d9488', '#a16207', '#71717a', '#3b82f6', '#059669', '#d97706', '#4f46e5', '#a1a1aa', '#dc2626'],
    dark: ['#f4f4f6', '#a1a1aa', '#60a5fa', '#34d399', '#fbbf24', '#71717a', '#93c5fd', '#6ee7b7', '#fcd34d', '#a5b4fc', '#d4d4d8', '#f87171'],
  },
} as const

export function currentPearlPaletteId(): keyof typeof PALETTE_SETS {
  if (typeof document === 'undefined') return 'liquid-glass'
  const id = document.documentElement.dataset.palette
  if (id && id in PALETTE_SETS) return id as keyof typeof PALETTE_SETS
  return 'liquid-glass'
}

export function isPearlDark(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark'
}

export function getPearlChartPalette(dark = isPearlDark(), palette = currentPearlPaletteId()): string[] {
  const family = PALETTE_SETS[palette] ?? PALETTE_SETS['liquid-glass']
  return [...(dark ? family.dark : family.light)]
}

export function createFineDoughnutDataset(data: number[], colors: string[]) {
  return {
    data,
    backgroundColor: colors,
    borderWidth: 0,
    borderRadius: data.length > 1 ? 999 : 0,
    spacing: data.length > 1 ? 4 : 0,
    hoverOffset: 6,
  }
}

export function createFineDoughnutOptions(params: {
  cutout?: string
  formatTooltipLabel: (context: any) => string
  onHoverIndex?: (index: number | null) => void
}) {
  const dark = isPearlDark()
  return {
    responsive: true,
    maintainAspectRatio: false,
    cutout: params.cutout ?? '80%',
    animation: {
      animateRotate: true,
      animateScale: false,
      duration: 680,
      easing: 'easeOutQuart' as const,
    },
    onHover: params.onHoverIndex
      ? (_event: unknown, elements: Array<{ index: number }>) => {
          params.onHoverIndex!(elements.length ? elements[0].index : null)
        }
      : undefined,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: dark ? 'rgba(20, 23, 31, 0.94)' : 'rgba(255, 255, 255, 0.96)',
        titleColor: dark ? '#f4f4f6' : '#18181b',
        bodyColor: dark ? '#cbd5e1' : '#52525b',
        borderColor: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)',
        borderWidth: 1,
        padding: 10,
        cornerRadius: 10,
        displayColors: true,
        boxPadding: 4,
        callbacks: {
          label: params.formatTooltipLabel,
        },
      },
    },
  }
}

export function safeColorAlpha(baseColor: string, alpha: number, fallback?: string): string {
  try {
    const parsed = color(baseColor)
    if (parsed && (parsed as unknown as { valid?: boolean }).valid !== false) {
      return parsed.alpha(alpha).rgbString()
    }
  } catch {
    // fall through
  }
  return fallback ?? baseColor
}

function withAlpha(baseColor: string, alpha: number): string {
  return safeColorAlpha(baseColor, alpha, baseColor)
}

export function createPillarGradient(
  ctx: CanvasRenderingContext2D | null | undefined,
  chartArea: { top: number; bottom: number } | undefined,
  baseColor: string,
  topAlpha = 0.94,
  bottomAlpha = 0.22
): string | CanvasGradient {
  const topColor = withAlpha(baseColor, topAlpha)
  if (!ctx || !chartArea || typeof ctx.createLinearGradient !== 'function') {
    return topColor
  }
  const height = chartArea.bottom - chartArea.top
  if (!Number.isFinite(height) || height <= 0) return topColor
  const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
  gradient.addColorStop(0, topColor)
  gradient.addColorStop(1, withAlpha(baseColor, bottomAlpha))
  return gradient
}

/**
 * Multi-stop horizontal stroke gradient so single-series curves carry glacial sheen.
 */
export function createLineStrokeGradient(
  ctx: CanvasRenderingContext2D | null | undefined,
  chartArea: { left: number; right: number } | undefined,
  baseColor: string,
  dark: boolean,
  palette = currentPearlPaletteId()
): string | CanvasGradient {
  if (!ctx || !chartArea || typeof ctx.createLinearGradient !== 'function') {
    return baseColor
  }
  const width = chartArea.right - chartArea.left
  if (!Number.isFinite(width) || width <= 0) return baseColor
  const gradient = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0)
  if (palette === 'liquid-glass') {
    if (dark) {
      gradient.addColorStop(0, '#38bdf8')
      gradient.addColorStop(0.55, '#60a5fa')
      gradient.addColorStop(1, '#a78bfa')
    } else {
      gradient.addColorStop(0, '#0b66e4')
      gradient.addColorStop(0.52, '#0ea5e9')
      gradient.addColorStop(1, '#4f46e5')
    }
    return gradient
  }
  if (palette === 'black-gold') {
    if (dark) {
      gradient.addColorStop(0, '#c69f4f')
      gradient.addColorStop(0.55, '#e2c57e')
      gradient.addColorStop(1, '#f4e0a8')
    } else {
      gradient.addColorStop(0, '#7c5918')
      gradient.addColorStop(0.52, '#a17828')
      gradient.addColorStop(1, '#c4983e')
    }
    return gradient
  }
  if (palette === 'wasteland-industrial') {
    if (dark) {
      gradient.addColorStop(0, '#ea7b14')
      gradient.addColorStop(0.55, '#f59e0b')
      gradient.addColorStop(1, '#fbbf24')
    } else {
      gradient.addColorStop(0, '#9a3412')
      gradient.addColorStop(0.52, '#c2550a')
      gradient.addColorStop(1, '#ea580c')
    }
    return gradient
  }
  if (palette === 'neutral-black') {
    if (dark) {
      gradient.addColorStop(0, '#a1a1aa')
      gradient.addColorStop(0.55, '#e4e4e7')
      gradient.addColorStop(1, '#ffffff')
    } else {
      gradient.addColorStop(0, '#09090b')
      gradient.addColorStop(0.55, '#3f3f46')
      gradient.addColorStop(1, '#71717a')
    }
    return gradient
  }
  gradient.addColorStop(0, baseColor)
  gradient.addColorStop(0.55, withAlpha(baseColor, dark ? 0.92 : 0.86))
  gradient.addColorStop(1, baseColor)
  return gradient
}

/**
 * Three-stop translucent vertical curtain fading seamlessly into the glass surface.
 */
export function createAreaAuraGradient(
  ctx: CanvasRenderingContext2D | null | undefined,
  chartArea: { top: number; bottom: number } | undefined,
  baseColor: string,
  dark: boolean
): string | CanvasGradient {
  const topColor = withAlpha(baseColor, dark ? 0.34 : 0.30)
  if (!ctx || !chartArea || typeof ctx.createLinearGradient !== 'function') {
    return topColor
  }
  const height = chartArea.bottom - chartArea.top
  if (!Number.isFinite(height) || height <= 0) return topColor
  const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
  gradient.addColorStop(0, topColor)
  gradient.addColorStop(0.55, withAlpha(baseColor, dark ? 0.11 : 0.09))
  gradient.addColorStop(1, withAlpha(baseColor, 0))
  return gradient
}

/**
 * Canvas plugin adding subtle stroke glow, hover crosshair guideline, and glass peak/terminal anchors.
 */
export function createTrendAtmospherePlugin(options: {
  accentColor: string
  surfaceColor: string
  dark: boolean
  showAnchors: boolean
}) {
  return {
    id: 'pearlTrendAtmosphere',
    beforeDatasetsDraw(chart: any) {
      const ctx: CanvasRenderingContext2D | undefined = chart?.ctx
      const area = chart?.chartArea
      if (!ctx || !area || typeof ctx.save !== 'function') return
      const activeElements = chart?.getActiveElements?.() ?? []
      if (activeElements.length && typeof ctx.createLinearGradient === 'function') {
        const x = activeElements[0]?.element?.x
        if (typeof x === 'number' && Number.isFinite(x)) {
          ctx.save()
          const lineGrad = ctx.createLinearGradient(0, area.top, 0, area.bottom)
          lineGrad.addColorStop(0, withAlpha(options.accentColor, 0))
          lineGrad.addColorStop(0.2, withAlpha(options.accentColor, options.dark ? 0.42 : 0.28))
          lineGrad.addColorStop(0.8, withAlpha(options.accentColor, options.dark ? 0.42 : 0.28))
          lineGrad.addColorStop(1, withAlpha(options.accentColor, 0))
          ctx.strokeStyle = lineGrad
          ctx.lineWidth = 1.25
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(x, area.top)
          ctx.lineTo(x, area.bottom)
          ctx.stroke()
          ctx.restore()
        }
      }
      ctx.save()
      ctx.shadowColor = withAlpha(options.accentColor, options.dark ? 0.42 : 0.24)
      ctx.shadowBlur = options.dark ? 14 : 10
      ctx.shadowOffsetY = 4
    },
    afterDatasetsDraw(chart: any) {
      const ctx: CanvasRenderingContext2D | undefined = chart?.ctx
      if (!ctx || typeof ctx.restore !== 'function') return
      ctx.restore()
      if (!options.showAnchors || typeof ctx.arc !== 'function') return
      const meta = chart?.getDatasetMeta?.(0)
      const data = chart?.data?.datasets?.[0]?.data
      if (!meta?.data?.length || !Array.isArray(data)) return
      let peakIdx = -1
      let peakVal = -Infinity
      let lastIdx = -1
      for (let i = 0; i < data.length; i++) {
        const v = data[i]
        if (typeof v === 'number' && Number.isFinite(v)) {
          lastIdx = i
          if (v > peakVal) {
            peakVal = v
            peakIdx = i
          }
        }
      }
      const indices = new Set<number>()
      if (peakIdx >= 0 && peakVal > 0) indices.add(peakIdx)
      if (lastIdx >= 0) indices.add(lastIdx)
      for (const idx of indices) {
        const pt = meta.data[idx]
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue
        const isPeak = idx === peakIdx && peakVal > 0
        ctx.save()
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, isPeak ? 8 : 6.5, 0, Math.PI * 2)
        ctx.fillStyle = withAlpha(options.accentColor, options.dark ? 0.24 : 0.16)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, isPeak ? 4 : 3.2, 0, Math.PI * 2)
        ctx.fillStyle = options.accentColor
        ctx.fill()
        ctx.lineWidth = 2
        ctx.strokeStyle = options.surfaceColor
        ctx.stroke()
        ctx.restore()
      }
    },
  }
}
