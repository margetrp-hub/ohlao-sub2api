/**
 * UsageTrendCanvas — Interactive dual-axis Combo (Requests bars + Cost/Tokens smooth curve)
 * and Stacked Area (Cost vs Standard / Input + Output + Cache stacked layers) with crosshair tooltip.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { TrendDataPoint } from '@/api/contracts/usage'

export type TrendChartVariant = 'combo' | 'stacked'

function compactNum(val: number): string {
  if (!Number.isFinite(val)) return '0'
  if (Math.abs(val) >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`
  return Math.round(val).toLocaleString()
}

function moneyShort(val: number): string {
  if (!Number.isFinite(val)) return '$0'
  if (val >= 100) return `$${val.toFixed(0)}`
  if (val >= 1) return `$${val.toFixed(2)}`
  if (val >= 0.01) return `$${val.toFixed(3)}`
  if (val === 0) return '$0'
  return `$${val.toFixed(4)}`
}

function moneyDetail(val: number): string {
  if (!Number.isFinite(val)) return '$0.0000'
  if (val >= 100) return `$${val.toFixed(2)}`
  return `$${val.toFixed(4)}`
}

function shortDateLabel(raw: string): string {
  return raw.replace(/^\d{4}-/, '').replace('T', ' ').slice(0, 11)
}

function niceMax(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(raw)))
  const frac = raw / exp
  const niceFrac =
    frac <= 1
      ? 1
      : frac <= 1.25
        ? 1.25
        : frac <= 1.5
          ? 1.5
          : frac <= 2
            ? 2
            : frac <= 2.5
              ? 2.5
              : frac <= 3
                ? 3
                : frac <= 4
                  ? 4
                  : frac <= 5
                    ? 5
                    : frac <= 6
                      ? 6
                      : frac <= 8
                        ? 8
                        : 10
  return niceFrac * exp
}

/** Monotone cubic Bezier path so curves never overshoot below zero. */
function buildSmoothPath(points: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const clampY = (y: number) => Math.max(minY, Math.min(maxY, y))
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6)
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6)
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

function buildAreaBetween(
  upper: Array<{ x: number; y: number }>,
  lower: Array<{ x: number; y: number }>,
  minY: number,
  maxY: number,
): string {
  if (!upper.length) return ''
  const top = buildSmoothPath(upper, minY, maxY)
  const revLower = [...lower].reverse()
  const bottom = revLower.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  return `${top} ${bottom} Z`
}

export function UsageTrendCanvas({
  data,
  kind,
  variant,
  isZh,
  emptyText,
  height = 232,
}: {
  data: TrendDataPoint[]
  kind: 'charge' | 'tokens'
  variant: TrendChartVariant
  isZh: boolean
  emptyText: string
  height?: number
}) {
  const uid = useId().replace(/:/g, '')
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [touchPinned, setTouchPinned] = useState(false)

  useEffect(() => {
    if (!touchPinned || typeof document === 'undefined') return
    const onDocDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (target && !wrapRef.current?.contains(target)) {
        setTouchPinned(false)
        setHoverIdx(null)
      }
    }
    document.addEventListener('pointerdown', onDocDown)
    return () => document.removeEventListener('pointerdown', onDocDown)
  }, [touchPinned])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width)
      if (w > 100) setWidth(w)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect?.width ?? 0)
      if (w > 100) setWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const renderWidth = width > 100 ? width : 680
  const padL = 64
  const padR = variant === 'combo' ? 44 : 18
  const padT = 14
  const padB = 28
  const plotW = Math.max(120, renderWidth - padL - padR)
  const plotH = Math.max(100, height - padT - padB)
  const baseY = padT + plotH

  const prepared = useMemo(() => {
    if (!data.length) return null
    const n = data.length
    const xAt = (i: number) => (n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW)

    const primaryVals = data.map((r) =>
      kind === 'charge'
        ? Number(r.actual_cost) || 0
        : Number(r.total_tokens) ||
          (Number(r.input_tokens) || 0) +
            (Number(r.output_tokens) || 0) +
            (Number(r.cache_read_tokens ?? r.cache_tokens) || 0),
    )
    const standardCosts = data.map((r) => Math.max(Number(r.cost) || 0, Number(r.actual_cost) || 0))
    const reqVals = data.map((r) => Number(r.requests) || 0)

    const cacheVals = data.map((r) => Number(r.cache_read_tokens ?? r.cache_tokens) || 0)
    const inputVals = data.map((r) => Number(r.input_tokens) || 0)
    const outputVals = data.map((r) => Number(r.output_tokens) || 0)
    const stackedTotals = data.map((_, i) => cacheVals[i] + inputVals[i] + outputVals[i])

    const rawMaxPrimary =
      variant === 'stacked'
        ? kind === 'charge'
          ? Math.max(...standardCosts, ...primaryVals, 0)
          : Math.max(...stackedTotals, 0)
        : Math.max(...primaryVals, 0)

    const maxPrimary = niceMax(rawMaxPrimary * 1.08)
    const maxReqs = niceMax(Math.max(...reqVals, 0) * 1.25)

    const yPrimary = (v: number) => baseY - (Math.max(0, v) / maxPrimary) * plotH
    const yReqs = (v: number) => baseY - (Math.max(0, v) / maxReqs) * (plotH * 0.72)

    const primaryPts = primaryVals.map((v, i) => ({ x: xAt(i), y: yPrimary(v) }))
    const stdCostPts = standardCosts.map((v, i) => ({ x: xAt(i), y: yPrimary(v) }))

    const baseLine = data.map((_, i) => ({ x: xAt(i), y: baseY }))
    const layer1Top = data.map((_, i) => ({ x: xAt(i), y: yPrimary(cacheVals[i]) }))
    const layer2Top = data.map((_, i) => ({ x: xAt(i), y: yPrimary(cacheVals[i] + inputVals[i]) }))
    const layer3Top = data.map((_, i) => ({
      x: xAt(i),
      y: yPrimary(cacheVals[i] + inputVals[i] + outputVals[i]),
    }))

    let peakIdx = 0
    for (let i = 1; i < primaryVals.length; i++) {
      if (primaryVals[i] > primaryVals[peakIdx]) peakIdx = i
    }

    const barW = Math.max(4, Math.min(24, (plotW / Math.max(n, 1)) * 0.44))

    // Pick at most 5 evenly spaced X ticks, always including first and last
    const tickCount = Math.min(n, renderWidth < 480 ? 3 : 5)
    const xTicks: number[] = []
    if (n === 1) {
      xTicks.push(0)
    } else {
      for (let t = 0; t < tickCount; t++) {
        const idx = Math.round((t / (tickCount - 1)) * (n - 1))
        if (!xTicks.includes(idx)) xTicks.push(idx)
      }
    }

    return {
      xAt,
      primaryVals,
      standardCosts,
      reqVals,
      cacheVals,
      inputVals,
      outputVals,
      maxPrimary,
      maxReqs,
      yPrimary,
      yReqs,
      primaryPts,
      stdCostPts,
      baseLine,
      layer1Top,
      layer2Top,
      layer3Top,
      peakIdx,
      barW,
      xTicks,
      hasRequests: reqVals.some((v) => v > 0),
      hasSavings: kind === 'charge' && data.some((r) => (r.cost || 0) > (r.actual_cost || 0) * 1.01),
    }
  }, [baseY, data, kind, padL, plotH, plotW, renderWidth, variant])

  const activeIndex = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < data.length ? hoverIdx : null
  const activeRow = activeIndex !== null ? data[activeIndex] : null
  const activeX = activeIndex !== null && prepared ? prepared.xAt(activeIndex) : 0
  const activeY =
    activeIndex !== null && prepared
      ? variant === 'stacked' && kind === 'tokens'
        ? prepared.layer3Top[activeIndex].y
        : prepared.primaryPts[activeIndex].y
      : 0

  const activeCachePct = (() => {
    if (!activeRow) return null
    const read = Number(activeRow.cache_read_tokens ?? activeRow.cache_tokens) || 0
    const denom =
      (Number(activeRow.input_tokens) || 0) +
      (Number(activeRow.cache_creation_tokens) || 0) +
      read
    if (denom <= 0 || read <= 0) return null
    return Math.round((read / denom) * 100)
  })()

  const resolveIndexFromPointer = (e: React.PointerEvent<SVGSVGElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect()
    const scaleX = renderWidth / Math.max(1, rect.width)
    const relX = (e.clientX - rect.left) * scaleX
    if (data.length === 1) return 0
    const ratio = (relX - padL) / Math.max(1, plotW)
    return Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1))))
  }

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'mouse' && !touchPinned) return
    setHoverIdx(resolveIndexFromPointer(e))
  }

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = resolveIndexFromPointer(e)
    if (e.pointerType !== 'mouse') {
      if (touchPinned && hoverIdx === idx) {
        setTouchPinned(false)
        setHoverIdx(null)
      } else {
        setTouchPinned(true)
        setHoverIdx(idx)
      }
    } else {
      setHoverIdx(idx)
    }
  }

  const yGridLevels = [0, 0.5, 1]
  const tooltipW = Math.min(196, Math.max(120, renderWidth - 16))
  const tooltipOnLeft = activeX > renderWidth * 0.52
  const tooltipLeft = tooltipOnLeft
    ? Math.max(8, Math.min(renderWidth - tooltipW - 8, activeX - tooltipW - 12))
    : Math.max(8, Math.min(renderWidth - tooltipW - 8, activeX + 12))

  return (
    <div ref={wrapRef} className="usage-interactive-chart">
      {!data.length || !prepared ? (
        <div className="usage-trend-empty" style={{ height }}>
          {emptyText}
        </div>
      ) : (
        <>
          <div className="usage-interactive-legend">
        {variant === 'combo' ? (
          <>
            <span className="legend-chip">
              <i style={{ background: 'var(--accent)' }} />
              {kind === 'charge' ? (isZh ? '实际消费' : 'Actual Cost') : isZh ? '总 Tokens' : 'Total Tokens'}
            </span>
            {prepared.hasRequests && (
              <span className="legend-chip">
                <i className="is-bar" />
                {isZh ? '请求次数（右轴）' : 'Requests (right)'}
              </span>
            )}
          </>
        ) : kind === 'tokens' ? (
          <>
            <span className="legend-chip">
              <i style={{ background: 'var(--info, var(--accent))' }} />
              {isZh ? '缓存命中' : 'Cache Hit'}
            </span>
            <span className="legend-chip">
              <i style={{ background: 'var(--success)' }} />
              {isZh ? '输入' : 'Input'}
            </span>
            <span className="legend-chip">
              <i style={{ background: 'var(--accent)' }} />
              {isZh ? '输出' : 'Output'}
            </span>
          </>
        ) : (
          <>
            <span className="legend-chip">
              <i style={{ background: 'var(--accent)' }} />
              {isZh ? '实扣费用' : 'Actual Cost'}
            </span>
            {prepared.hasSavings && (
              <span className="legend-chip">
                <i className="is-dashed" />
                {isZh ? '标准原价' : 'List Price'}
              </span>
            )}
          </>
        )}
      </div>

      <div className="usage-interactive-svg-wrap" style={{ height }}>
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${renderWidth} ${height}`}
          role="img"
          aria-label={kind === 'charge' ? (isZh ? '费用趋势图' : 'Cost trend') : isZh ? 'Token 趋势图' : 'Token trend'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse' && !touchPinned) setHoverIdx(null)
          }}
        >
          <defs>
            <linearGradient id={`grad-main-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id={`grad-cache-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--info, var(--accent))" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--info, var(--accent))" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id={`grad-input-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--success)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--success)" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id={`grad-output-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.06" />
            </linearGradient>
          </defs>

          {/* Horizontal dashed grid & left Y-axis */}
          {yGridLevels.map((lvl) => {
            const y = baseY - lvl * plotH
            const val = prepared.maxPrimary * lvl
            const reqVal = prepared.maxReqs * lvl
            return (
              <g key={lvl}>
                <line
                  x1={padL}
                  x2={renderWidth - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={lvl === 0 ? undefined : '3 4'}
                  strokeOpacity={lvl === 0 ? 0.9 : 0.6}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="usage-axis-tick"
                >
                  {kind === 'charge' ? moneyShort(val) : compactNum(val)}
                </text>
                {variant === 'combo' && prepared.hasRequests && lvl > 0 && (
                  <text
                    x={renderWidth - padR + 8}
                    y={y + 4}
                    textAnchor="start"
                    className="usage-axis-tick usage-axis-tick-right"
                  >
                    {compactNum(reqVal)}
                  </text>
                )}
              </g>
            )
          })}

          {/* Mode 1: Combo (Requests background bars + Primary smooth line/area) */}
          {variant === 'combo' && (
            <>
              {prepared.hasRequests &&
                prepared.reqVals.map((req, i) => {
                  const x = prepared.xAt(i) - prepared.barW / 2
                  const y = prepared.yReqs(req)
                  const h = Math.max(0, baseY - y)
                  const active = activeIndex === i
                  return (
                    <rect
                      key={i}
                      x={x}
                      y={y}
                      width={prepared.barW}
                      height={h}
                      rx={Math.min(4, prepared.barW / 2)}
                      className={`usage-combo-bar${active ? ' is-active' : ''}`}
                    />
                  )
                })}
              <path
                d={buildAreaBetween(prepared.primaryPts, prepared.baseLine, padT, baseY)}
                fill={`url(#grad-main-${uid})`}
              />
              <path
                d={buildSmoothPath(prepared.primaryPts, padT, baseY)}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.25}
                strokeLinecap="round"
              />
              {/* Subtle peak indicator */}
              {prepared.primaryVals[prepared.peakIdx] > 0 && (
                <circle
                  cx={prepared.primaryPts[prepared.peakIdx].x}
                  cy={prepared.primaryPts[prepared.peakIdx].y}
                  r={3.5}
                  fill="var(--surface)"
                  stroke="var(--accent)"
                  strokeWidth={2}
                />
              )}
            </>
          )}

          {/* Mode 2: Stacked Area */}
          {variant === 'stacked' && kind === 'tokens' && (
            <>
              <path
                d={buildAreaBetween(prepared.layer1Top, prepared.baseLine, padT, baseY)}
                fill={`url(#grad-cache-${uid})`}
              />
              <path
                d={buildSmoothPath(prepared.layer1Top, padT, baseY)}
                fill="none"
                stroke="var(--info, var(--accent))"
                strokeWidth={1.6}
              />
              <path
                d={buildAreaBetween(prepared.layer2Top, prepared.layer1Top, padT, baseY)}
                fill={`url(#grad-input-${uid})`}
              />
              <path
                d={buildSmoothPath(prepared.layer2Top, padT, baseY)}
                fill="none"
                stroke="var(--success)"
                strokeWidth={1.6}
              />
              <path
                d={buildAreaBetween(prepared.layer3Top, prepared.layer2Top, padT, baseY)}
                fill={`url(#grad-output-${uid})`}
              />
              <path
                d={buildSmoothPath(prepared.layer3Top, padT, baseY)}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1.8}
              />
            </>
          )}

          {variant === 'stacked' && kind === 'charge' && (
            <>
              {prepared.hasSavings && (
                <>
                  <path
                    d={buildAreaBetween(prepared.stdCostPts, prepared.primaryPts, padT, baseY)}
                    fill="color-mix(in srgb, var(--success) 12%, transparent)"
                  />
                  <path
                    d={buildSmoothPath(prepared.stdCostPts, padT, baseY)}
                    fill="none"
                    stroke="var(--muted)"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                </>
              )}
              <path
                d={buildAreaBetween(prepared.primaryPts, prepared.baseLine, padT, baseY)}
                fill={`url(#grad-main-${uid})`}
              />
              <path
                d={buildSmoothPath(prepared.primaryPts, padT, baseY)}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.25}
              />
            </>
          )}

          {/* X-axis ticks (first = start, last = end -> ZERO right-edge clipping!) */}
          {prepared.xTicks.map((idx, pos) => {
            const x = prepared.xAt(idx)
            const anchor =
              prepared.xTicks.length === 1
                ? 'middle'
                : pos === 0
                  ? 'start'
                  : pos === prepared.xTicks.length - 1
                    ? 'end'
                    : 'middle'
            return (
              <text
                key={idx}
                x={x}
                y={height - 6}
                textAnchor={anchor}
                className="usage-axis-tick"
              >
                {shortDateLabel(data[idx].date)}
              </text>
            )
          })}

          {/* Interactive Crosshair */}
          {activeIndex !== null && (
            <g className="usage-crosshair" pointerEvents="none">
              <line
                x1={activeX}
                x2={activeX}
                y1={padT}
                y2={baseY}
                stroke="var(--accent)"
                strokeWidth={1}
                strokeDasharray="3 3"
                strokeOpacity={0.75}
              />
              <circle
                cx={activeX}
                cy={activeY}
                r={7}
                fill="var(--accent)"
                fillOpacity={0.18}
              />
              <circle
                cx={activeX}
                cy={activeY}
                r={4}
                fill="var(--surface)"
                stroke="var(--accent)"
                strokeWidth={2.2}
              />
            </g>
          )}
        </svg>

        {/* Frosted Floating Crosshair Tooltip */}
        {activeRow && activeIndex !== null && (
          <div
            className={`usage-chart-tooltip${tooltipOnLeft ? ' is-left' : ''}`}
            style={{
              left: tooltipLeft,
              top: 8,
              maxWidth: 'min(196px, calc(100% - 16px))',
            }}
          >
            <div className="usage-tt-head">
              <strong>{shortDateLabel(activeRow.date)}</strong>
              <span>
                {activeRow.requests || 0} {isZh ? '次请求' : 'req'}
              </span>
            </div>
            <div className="usage-tt-row">
              <span>{isZh ? '实际消费' : 'Actual Cost'}</span>
              <b style={{ color: 'var(--accent)' }}>{moneyDetail(Number(activeRow.actual_cost) || 0)}</b>
            </div>
            {(Number(activeRow.cost) || 0) > (Number(activeRow.actual_cost) || 0) * 1.01 && (
              <div className="usage-tt-row">
                <span>{isZh ? '较原价节省' : 'Saved'}</span>
                <b style={{ color: 'var(--success)' }}>
                  -{moneyDetail((Number(activeRow.cost) || 0) - (Number(activeRow.actual_cost) || 0))}
                </b>
              </div>
            )}
            <div className="usage-tt-divider" />
            <div className="usage-tt-row">
              <span>{isZh ? '输入 / 输出' : 'In / Out'}</span>
              <b>
                {compactNum(Number(activeRow.input_tokens) || 0)} /{' '}
                {compactNum(Number(activeRow.output_tokens) || 0)}
              </b>
            </div>
            {(Number(activeRow.cache_read_tokens ?? activeRow.cache_tokens) || 0) > 0 && (
              <div className="usage-tt-row">
                <span>{isZh ? '缓存命中' : 'Cache Hit'}</span>
                <b style={{ color: 'var(--info, var(--accent))' }}>
                  {compactNum(Number(activeRow.cache_read_tokens ?? activeRow.cache_tokens) || 0)}
                  {activeCachePct != null ? ` (${activeCachePct}%)` : ''}
                </b>
              </div>
            )}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  )
}
