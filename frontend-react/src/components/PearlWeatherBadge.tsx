/**
 * PearlWeatherBadge — 1:1 React 19 port of Vue
 * `frontend/src/ui/pearl/components/header/PearlWeatherBadge.vue`.
 * Main-site live AI weather pill + click-to-open provider radar popover.
 * Strictly zero-render on subsite domains.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useUiPortalThemeProps } from '@ai-design-system/react/primitives'
import {
  ArrowUpRight,
  ChevronDown,
  Cloud,
  CloudLightning,
  CloudSun,
  RefreshCw,
  Sparkles,
  Sun,
} from 'lucide-react'
import { monitorDomain } from '@/api/domains/monitor'
import type { PublicTelemetryProviderRadar } from '@/api/contracts/monitor'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'

function WeatherIcon({ code, size }: { code: string; size: number }) {
  switch (code) {
    case 'sunny':
      return <Sun size={size} aria-hidden="true" />
    case 'breeze':
      return <CloudSun size={size} aria-hidden="true" />
    case 'cloudy':
      return <Cloud size={size} aria-hidden="true" />
    case 'storm':
      return <CloudLightning size={size} aria-hidden="true" />
    default:
      return <Sparkles size={size} aria-hidden="true" />
  }
}

function weatherLabel(code: string, isZh: boolean): string {
  if (isZh) {
    switch (code) {
      case 'sunny': return '晴朗'
      case 'breeze': return '微风'
      case 'cloudy': return '多云'
      case 'storm': return '波动'
      default: return '平稳'
    }
  }
  switch (code) {
    case 'sunny': return 'Sunny'
    case 'breeze': return 'Clear'
    case 'cloudy': return 'Cloudy'
    case 'storm': return 'Alert'
    default: return 'Calm'
  }
}

function overallStatusLabel(code: string, isZh: boolean): string {
  if (isZh) {
    switch (code) {
      case 'sunny':
      case 'breeze': return '全站畅通'
      case 'cloudy': return '轻微波动'
      case 'storm': return '部分异常'
      default: return '平稳待机'
    }
  }
  switch (code) {
    case 'sunny':
    case 'breeze': return 'All Clear'
    case 'cloudy': return 'Minor Dip'
    case 'storm': return 'Degraded'
    default: return 'Standby'
  }
}

function shortProviderName(p: PublicTelemetryProviderRadar): string {
  switch (p.provider) {
    case 'openai': return 'OpenAI'
    case 'anthropic': return 'Claude'
    case 'gemini': return 'Gemini'
    default: return p.display_name || p.provider
  }
}

function providerTone(p: PublicTelemetryProviderRadar): 'healthy' | 'warning' | 'critical' | 'idle' {
  if (p.local_status === 'idle') return 'idle'
  if (p.local_success_rate >= 97.5) return 'healthy'
  if (p.local_success_rate >= 90) return 'warning'
  return 'critical'
}

function providerStatusText(p: PublicTelemetryProviderRadar, isZh: boolean): string {
  const tone = providerTone(p)
  if (isZh) {
    if (tone === 'healthy') return '畅通'
    if (tone === 'warning') return '轻度波动'
    if (tone === 'critical') return '异常'
    return '待机'
  }
  if (tone === 'healthy') return 'Healthy'
  if (tone === 'warning') return 'Mild Dip'
  if (tone === 'critical') return 'Issue'
  return 'Idle'
}

function officialChip(
  p: PublicTelemetryProviderRadar,
  isZh: boolean,
): { text: string; tone: 'ok' | 'warn' | 'bad' | 'muted' } {
  const st = (p.official_status || '').toLowerCase()
  const routed = p.blame_verdict === 'official_issue_routed'
  if (st === 'operational') {
    return { text: isZh ? '官方正常' : 'Official OK', tone: 'ok' }
  }
  if (st === 'degraded' || st === 'partial_outage') {
    return {
      text: isZh
        ? routed ? '官方波动·已护航' : '官方波动'
        : routed ? 'Official Dip · Routed' : 'Official Dip',
      tone: 'warn',
    }
  }
  if (st === 'major_outage') {
    return {
      text: isZh
        ? routed ? '官方故障·备池护航' : '官方故障'
        : routed ? 'Official Down · Routed' : 'Official Outage',
      tone: 'bad',
    }
  }
  return { text: isZh ? '官方检测中' : 'Official N/A', tone: 'muted' }
}

function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--'
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.round(ms)}ms`
}

function barPercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return '0%'
  return `${Math.max(4, Math.min(100, rate))}%`
}

export function PearlWeatherBadge({ compact = false }: { compact?: boolean }) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const navigate = useNavigate()
  const isSubsite = useAppStore((s) => s.isSubsite)
  const publicSettings = useAppStore((s) => s.publicSettings)

  const injectedSubsite =
    typeof window !== 'undefined' && Boolean(window.__APP_CONFIG__?.is_subsite)
  const isVisible = !isSubsite && !publicSettings?.is_subsite && !injectedSubsite

  const telemetryQuery = useQuery({
    queryKey: ['public-telemetry-overview'],
    queryFn: ({ signal }) => monitorDomain.getTelemetryOverview(signal),
    enabled: isVisible && !import.meta.env.VITEST,
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  })

  const overview = telemetryQuery.data
  const providers = overview?.providers ?? []
  const aggregateRate =
    typeof overview?.success_rate === 'number' && Number.isFinite(overview.success_rate)
      ? overview.success_rate
      : null

  const overallCode: 'sunny' | 'breeze' | 'cloudy' | 'storm' | 'calm' = useMemo(() => {
    const state = overview?.health_state
    if (state === 'outage' || (aggregateRate !== null && aggregateRate < 85)) return 'storm'
    if (state === 'degraded' || (aggregateRate !== null && aggregateRate < 96)) return 'cloudy'
    if (aggregateRate !== null && aggregateRate >= 99) return 'sunny'
    if (aggregateRate !== null) return 'breeze'
    return 'calm'
  }, [aggregateRate, overview?.health_state])

  const slides = useMemo(() => {
    const base: Array<{ key: string; code: string; label: string; rate: number | null }> = [
      {
        key: 'overall',
        code: overallCode,
        label: isZh ? `AI天气·${weatherLabel(overallCode, true)}` : `AI · ${weatherLabel(overallCode, false)}`,
        rate: aggregateRate !== null ? Number(aggregateRate.toFixed(1)) : null,
      },
    ]
    for (const p of providers) {
      if (p.local_status === 'idle') continue
      base.push({
        key: p.provider,
        code: p.weather_code || 'sunny',
        label: shortProviderName(p),
        rate: Number(p.local_success_rate.toFixed(1)),
      })
    }
    return base
  }, [aggregateRate, isZh, overallCode, providers])

  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [slideIndex, setSlideIndex] = useState(0)
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({})
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const portalProps = useUiPortalThemeProps()

  const currentSlide = slides[slideIndex % slides.length] ?? slides[0]

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined' || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const margin = 12
    const width = Math.min(392, vw - margin * 2)
    let left = rect.left
    if (left + width > vw - margin) left = rect.right - width
    left = Math.max(margin, Math.min(left, vw - width - margin))
    const top = Math.max(margin, Math.min(rect.bottom + 8, vh - 160))
    const maxHeight = Math.max(220, vh - top - margin)
    setPopoverStyle({
      position: 'fixed',
      top: Math.round(top),
      left: Math.round(left),
      width: Math.round(width),
      maxHeight: Math.round(maxHeight),
    })
  }, [])

  useEffect(() => {
    if (!isVisible || open || hovered || slides.length <= 1) return
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    const timer = window.setInterval(() => {
      setSlideIndex((idx) => (idx + 1) % slides.length)
    }, 4500)
    return () => window.clearInterval(timer)
  }, [hovered, isVisible, open, slides.length])

  useEffect(() => {
    if (!open) return
    updatePosition()
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        updatePosition()
      })
    }
    document.addEventListener('click', onDocClick)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onScroll, { passive: true })
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener('click', onDocClick)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, updatePosition])

  if (!isVisible) return null

  return (
    <div ref={rootRef} className="pearl-weather-wrap" data-testid="pearl-weather-badge">
      <button
        ref={triggerRef}
        type="button"
        className={`pearl-weather-pill is-${currentSlide.code}${compact ? ' is-compact' : ''}`}
        aria-expanded={open}
        title={isZh ? '点击查看主流 AI 平台实时状态' : 'Click to inspect live AI provider status'}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
      >
        <span key={currentSlide.key} className="pearl-weather-slide">
          <span className={`pearl-weather-emoji is-${currentSlide.code}`}>
            <WeatherIcon code={currentSlide.code} size={13} />
          </span>
          <span className="pearl-weather-label">{currentSlide.label}</span>
          {currentSlide.rate !== null ? (
            <span className="pearl-weather-rate">{currentSlide.rate}%</span>
          ) : null}
        </span>
        <ChevronDown
          size={12}
          className={`pearl-weather-caret${open ? ' is-open' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div {...portalProps}>
            <div
              ref={popoverRef}
              className="pearl-weather-popover"
              style={popoverStyle}
              role="dialog"
              aria-label={isZh ? 'AI 实时状态概览' : 'Live AI Status Overview'}
              onClick={(e) => e.stopPropagation()}
            >
              <header className="pearl-weather-pop-head">
                <div className="pearl-weather-head-top">
                  <div className="pearl-weather-head-title">
                    <span className={`pearl-weather-head-emoji is-${overallCode}`}>
                      <WeatherIcon code={overallCode} size={18} />
                    </span>
                    <div>
                      <div className="pearl-weather-head-row">
                        <strong>{isZh ? 'AI 实时天气' : 'Live AI Status'}</strong>
                        <span className={`pearl-weather-state-chip is-${overallCode}`}>
                          {overallStatusLabel(overallCode, isZh)}
                        </span>
                      </div>
                      <p className="pearl-weather-head-sub">
                        {isZh
                          ? '近 1 小时实测可用率（已排除客户端错参）'
                          : 'Last 1h filtered availability (client errors excluded)'}
                      </p>
                    </div>
                  </div>
                  <div className="pearl-weather-head-actions">
                    {aggregateRate !== null ? (
                      <strong className={`pearl-weather-hero-rate is-${overallCode}`}>
                        {aggregateRate.toFixed(1)}%
                      </strong>
                    ) : null}
                    <button
                      type="button"
                      className="pearl-weather-refresh"
                      disabled={telemetryQuery.isFetching}
                      title={isZh ? '刷新状态' : 'Refresh'}
                      onClick={() => void telemetryQuery.refetch()}
                    >
                      <RefreshCw size={13} className={telemetryQuery.isFetching ? 'animate-spin' : undefined} />
                    </button>
                  </div>
                </div>
                {aggregateRate !== null ? (
                  <div className="pearl-weather-hero-bar" aria-hidden="true">
                    <span
                      className={`pearl-weather-hero-fill is-${overallCode}`}
                      style={{ width: barPercent(aggregateRate) }}
                    />
                  </div>
                ) : null}
              </header>

              {providers.length > 0 ? (
                <div className="pearl-weather-list">
                  {providers.map((p) => {
                    const tone = providerTone(p)
                    const off = officialChip(p, isZh)
                    return (
                      <div key={p.provider} className="pearl-weather-card">
                        <div className="pearl-weather-card-top">
                          <div className="pearl-weather-card-name">
                            <span className={`pearl-weather-dot is-${tone}`} aria-hidden="true" />
                            <strong>{shortProviderName(p)}</strong>
                            <span className={`pearl-weather-pill-tag is-${tone}`}>
                              {providerStatusText(p, isZh)}
                            </span>
                          </div>
                          <strong className={`pearl-weather-card-rate is-${tone}`}>
                            {p.local_status !== 'idle' ? `${p.local_success_rate.toFixed(1)}%` : '--'}
                          </strong>
                        </div>
                        <div className="pearl-weather-meter" aria-hidden="true">
                          <span
                            className={`pearl-weather-meter-fill is-${tone}`}
                            style={{ width: p.local_status !== 'idle' ? barPercent(p.local_success_rate) : '0%' }}
                          />
                        </div>
                        <div className="pearl-weather-meta">
                          <span className={`pearl-weather-meta-chip is-off-${off.tone}`}>
                            <i className="pearl-weather-mini-dot" aria-hidden="true" />
                            {off.text}
                          </span>
                          {p.avg_ttft_ms > 0 ? (
                            <span className="pearl-weather-meta-chip">
                              {isZh ? '首字' : 'TTFT'} {formatLatency(p.avg_ttft_ms)}
                            </span>
                          ) : null}
                          {p.avg_tps > 0 ? (
                            <span className="pearl-weather-meta-chip">
                              {Math.round(p.avg_tps)} tok/s
                            </span>
                          ) : p.cache_hit_rate > 0 ? (
                            <span className="pearl-weather-meta-chip">
                              {isZh ? '缓存' : 'Cache'} {Math.round(p.cache_hit_rate)}%
                            </span>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="pearl-weather-empty">
                  {isZh ? '正在同步全站实时通道状态…' : 'Syncing live channel telemetry…'}
                </div>
              )}

              <footer className="pearl-weather-pop-foot">
                <button
                  type="button"
                  className="pearl-weather-link"
                  onClick={() => {
                    setOpen(false)
                    void navigate('/monitor')
                  }}
                >
                  <span>{isZh ? '查看全部分组监控与测速' : 'Open Full Status Monitor & Speed Test'}</span>
                  <ArrowUpRight size={14} />
                </button>
              </footer>
            </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
