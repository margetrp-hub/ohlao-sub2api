/**
 * GatewayConstellation — Interactive multi-model routing astrolabe for Chapter 05.
 * Replaces the old stretched-oval video box with a crisp geometric circular instrument
 * backed by live /api/v1/model-plaza group & pricing data (zero hardcoded rates/models).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight } from 'lucide-react'
import { PlaneLink } from '@/app/PlaneLink'
import { PlatformIcon } from '@/components/PlatformIcon'
import { catalogDomain } from '@/api/domains/catalog'

type ProtocolId = 'all' | 'responses' | 'messages' | 'v1beta' | 'chat'

interface ProviderSpec {
  id: string
  label: string
  maker: string
  angleDeg: number
  protocols: ProtocolId[]
  endpoint: string
  accent: string
  fallbackModel: string
}

const PROVIDER_RING: ReadonlyArray<ProviderSpec> = [
  { id: 'openai', label: 'GPT', maker: 'OpenAI', angleDeg: -90, protocols: ['responses', 'chat'], endpoint: '/v1/responses', accent: '#34d399', fallbackModel: 'GPT · Codex' },
  { id: 'anthropic', label: 'Claude', maker: 'Anthropic', angleDeg: -45, protocols: ['messages', 'chat'], endpoint: '/v1/messages', accent: '#f59e0b', fallbackModel: 'Claude' },
  { id: 'gemini', label: 'Gemini', maker: 'Google', angleDeg: 0, protocols: ['v1beta', 'chat'], endpoint: '/v1beta/models', accent: '#60a5fa', fallbackModel: 'Gemini' },
  { id: 'grok', label: 'Grok', maker: 'xAI', angleDeg: 45, protocols: ['chat', 'responses'], endpoint: '/v1/chat/completions', accent: '#e2e8f0', fallbackModel: 'Grok' },
  { id: 'deepseek', label: 'DeepSeek', maker: 'DeepSeek', angleDeg: 90, protocols: ['chat'], endpoint: '/v1/chat/completions', accent: '#38bdf8', fallbackModel: 'DeepSeek' },
  { id: 'zhipu', label: 'GLM', maker: 'Zhipu AI', angleDeg: 135, protocols: ['chat'], endpoint: '/v1/chat/completions', accent: '#818cf8', fallbackModel: 'GLM' },
  { id: 'kimi', label: 'Kimi', maker: 'Moonshot', angleDeg: 180, protocols: ['chat', 'messages'], endpoint: '/v1/chat/completions', accent: '#c084fc', fallbackModel: 'Kimi' },
  { id: 'minimax', label: 'MiniMax', maker: 'MiniMax', angleDeg: 225, protocols: ['chat', 'messages'], endpoint: '/v1/chat/completions', accent: '#fb7185', fallbackModel: 'MiniMax' },
]

const PROTOCOL_TABS: ReadonlyArray<{ id: ProtocolId; label: string; labelZh: string }> = [
  { id: 'all', label: 'All', labelZh: '全部协议' },
  { id: 'responses', label: 'Responses', labelZh: 'Responses' },
  { id: 'messages', label: 'Messages', labelZh: 'Messages' },
  { id: 'v1beta', label: 'v1beta', labelZh: 'v1beta' },
  { id: 'chat', label: 'Chat', labelZh: 'Chat' },
]

function resolveProviderBucket(rawPlatform: string, modelName: string): string | null {
  const p = rawPlatform.toLowerCase().trim()
  const m = modelName.toLowerCase().trim()
  if (m.includes('claude')) return 'anthropic'
  if (m.includes('gemini')) return 'gemini'
  if (m.includes('grok')) return 'grok'
  if (m.includes('deepseek')) return 'deepseek'
  if (m.includes('glm')) return 'zhipu'
  if (m.includes('kimi') || m.includes('moonshot')) return 'kimi'
  if (m.includes('minimax')) return 'minimax'
  if (/^(gpt|o[134]|codex|chatgpt)/.test(m)) return 'openai'
  if (p === 'anthropic' || p === 'claude') return 'anthropic'
  if (p === 'gemini' || p === 'google' || p === 'antigravity') return 'gemini'
  if (p === 'xai' || p === 'grok') return 'grok'
  if (p === 'deepseek') return 'deepseek'
  if (p === 'zhipu' || p === 'glm') return 'zhipu'
  if (p === 'kimi' || p === 'moonshot') return 'kimi'
  if (p === 'minimax') return 'minimax'
  if (p === 'openai') return 'openai'
  return null
}

export function GatewayConstellation({
  brandName,
  zh,
}: {
  brandName: string
  zh: boolean
}) {
  const [protocol, setProtocol] = useState<ProtocolId>('all')
  const [focusedId, setFocusedId] = useState<string>('anthropic')
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setPrefersReducedMotion(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    try {
      if (prefersReducedMotion) {
        svg.pauseAnimations?.()
      } else {
        svg.unpauseAnimations?.()
      }
    } catch {
      // Ignore environments without SVG SMIL control methods
    }
  }, [prefersReducedMotion])

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = -1
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PROTOCOL_TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + PROTOCOL_TABS.length) % PROTOCOL_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = PROTOCOL_TABS.length - 1
    if (nextIdx < 0) return
    e.preventDefault()
    setProtocol(PROTOCOL_TABS[nextIdx].id)
    tabRefs.current[nextIdx]?.focus()
  }

  const plazaQuery = useQuery({
    queryKey: ['public-home-constellation-plaza'],
    queryFn: ({ signal }) => catalogDomain.getModelPlaza({ signal }).catch(() => null),
    staleTime: 120_000,
  })

  const liveByPlatform = useMemo(() => {
    const map = new Map<string, { models: Set<string>; minRate: number | null; sampleModel: string }>()
    const groups = plazaQuery.data?.groups ?? []
    for (const g of groups) {
      const rateRaw = typeof g.user_rate_multiplier === 'number' && g.user_rate_multiplier > 0
        ? g.user_rate_multiplier
        : g.rate_multiplier
      const rate = typeof rateRaw === 'number' && rateRaw > 0 ? rateRaw : null
      const models = Array.isArray(g.models) ? g.models : []
      if (models.length === 0) {
        const bucket = resolveProviderBucket(String(g.platform || ''), '')
        if (bucket) {
          const prev = map.get(bucket) ?? { models: new Set<string>(), minRate: null, sampleModel: '' }
          if (rate !== null && (prev.minRate === null || rate < prev.minRate)) prev.minRate = rate
          map.set(bucket, prev)
        }
        continue
      }
      for (const item of models) {
        const name = typeof item === 'string' ? item : item?.name || ''
        const bucket = resolveProviderBucket(String(item?.platform || g.platform || ''), name)
        if (!bucket) continue
        const prev = map.get(bucket) ?? { models: new Set<string>(), minRate: null, sampleModel: '' }
        if (name) {
          prev.models.add(name)
          if (!prev.sampleModel) prev.sampleModel = name
        }
        if (rate !== null && (prev.minRate === null || rate < prev.minRate)) {
          prev.minRate = rate
        }
        map.set(bucket, prev)
      }
    }
    const out = new Map<string, { modelCount: number; minRate: number | null; sampleModel: string }>()
    for (const [k, v] of map.entries()) {
      out.set(k, { modelCount: v.models.size, minRate: v.minRate, sampleModel: v.sampleModel })
    }
    return out
  }, [plazaQuery.data])

  const activeNode = useMemo(
    () => PROVIDER_RING.find((p) => p.id === focusedId) ?? PROVIDER_RING[0],
    [focusedId],
  )
  const activeStats = liveByPlatform.get(activeNode.id)
  const shortBrand = brandName.replace(/\s+AI$/i, '').trim() || brandName

  return (
    <div className="gw-constellation" aria-label={zh ? '多模型统一路由星盘' : 'Multi-model routing constellation'}>
      <header className="gw-constellation-head">
        <div className="gw-proto-tabs" role="tablist" aria-label={zh ? '兼容协议筛选' : 'Protocols'}>
          {PROTOCOL_TABS.map((tab, idx) => (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el
              }}
              type="button"
              role="tab"
              aria-selected={protocol === tab.id}
              tabIndex={protocol === tab.id ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              onClick={() => setProtocol(tab.id)}
            >
              {zh ? tab.labelZh : tab.label}
            </button>
          ))}
        </div>
        <span className="gw-live-tag">
          <i aria-hidden="true" />
          {zh ? '统一网关' : 'Unified'}
        </span>
      </header>

      <div className="gw-astrolabe-stage">
        <div className="gw-astrolabe-circle">
          {/* Precision Engraved Architectural Armillary Rings + Radial Spoke */}
          <svg ref={svgRef} className="gw-astrolabe-svg" viewBox="0 0 400 400" aria-hidden="true">
            <defs>
              <radialGradient id="gw-core-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="var(--gw-glow-center)" stopOpacity="0.26" />
                <stop offset="60%" stopColor="var(--gw-glow-mid)" stopOpacity="0.06" />
                <stop offset="100%" stopColor="var(--gw-glow-mid)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="200" cy="200" r="176" fill="url(#gw-core-glow)" />
            <circle cx="200" cy="200" r="164" fill="none" stroke="var(--gw-ring-outer)" strokeWidth="0.75" />
            <circle cx="200" cy="200" r="146" fill="none" stroke="var(--gw-ring-gold)" strokeWidth="1" />
            {/* 36 Fine Horological Armillary Degree Ticks */}
            {Array.from({ length: 36 }).map((_, i) => {
              const rad = (i * 10 * Math.PI) / 180
              const r1 = i % 3 === 0 ? 157 : 160
              const r2 = 164
              return (
                <line
                  key={i}
                  x1={200 + Math.cos(rad) * r1}
                  y1={200 + Math.sin(rad) * r1}
                  x2={200 + Math.cos(rad) * r2}
                  y2={200 + Math.sin(rad) * r2}
                  stroke="var(--gw-ring-gold)"
                  strokeWidth={i % 3 === 0 ? 1 : 0.6}
                  opacity={i % 3 === 0 ? 0.6 : 0.34}
                />
              )
            })}
            <circle
              cx="200"
              cy="200"
              r="108"
              fill="none"
              stroke="var(--gw-ring-dash)"
              strokeWidth="0.9"
              strokeDasharray="2 7"
              className="gw-orbit-dash"
            />
            <circle cx="200" cy="200" r="64" fill="none" stroke="var(--gw-ring-gold)" strokeWidth="1" />

            {PROVIDER_RING.map((p) => {
              const rad = (p.angleDeg * Math.PI) / 180
              const x2 = 200 + Math.cos(rad) * 146
              const y2 = 200 + Math.sin(rad) * 146
              const x1 = 200 + Math.cos(rad) * 54
              const y1 = 200 + Math.sin(rad) * 54
              const matched = protocol === 'all' || p.protocols.includes(protocol)
              const isFocus = p.id === activeNode.id
              return (
                <g key={p.id}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isFocus ? 'var(--gw-spoke-active)' : matched ? 'var(--gw-spoke-matched)' : 'var(--gw-spoke-dim)'}
                    strokeWidth={isFocus ? 1.6 : 0.85}
                    strokeDasharray={isFocus ? undefined : '2 5'}
                    className={isFocus ? 'gw-spoke-draw' : undefined}
                  />
                  {isFocus && !prefersReducedMotion && (
                    <circle r="3.2" fill="var(--gw-spoke-active)" className="gw-spoke-pulse-dot">
                      <animate attributeName="cx" from={x1} to={x2} dur="1.9s" repeatCount="indefinite" />
                      <animate attributeName="cy" from={y1} to={y2} dur="1.9s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.82;1" dur="1.9s" repeatCount="indefinite" />
                    </circle>
                  )}
                </g>
              )
            })}
          </svg>

          {/* Center Gateway Core Emblem */}
          <div className="gw-core-hub">
            <span className="gw-core-eyebrow">GATEWAY</span>
            <strong>{shortBrand}</strong>
          </div>

          {/* 8 Perfectly Positioned Provider Nodes with Real Brand Logos */}
          {PROVIDER_RING.map((p, idx) => {
            const rad = (p.angleDeg * Math.PI) / 180
            const leftPct = 50 + Math.cos(rad) * 36.5
            const topPct = 50 + Math.sin(rad) * 36.5
            const matched = protocol === 'all' || p.protocols.includes(protocol)
            const isFocus = p.id === activeNode.id
            const st = liveByPlatform.get(p.id)
            return (
              <button
                key={p.id}
                type="button"
                className={`gw-node${isFocus ? ' is-focused' : ''}${matched ? '' : ' is-dimmed'}`}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  '--node-accent': p.accent,
                  '--node-idx': idx,
                } as React.CSSProperties}
                onMouseEnter={() => setFocusedId(p.id)}
                onFocus={() => setFocusedId(p.id)}
                onClick={() => setFocusedId(p.id)}
              >
                <span className="gw-node-icon">
                  <PlatformIcon platform={p.id} size="sm" />
                </span>
                <span className="gw-node-label">
                  <b>{p.label}</b>
                  <small>{st?.minRate != null ? `${st.minRate}×` : p.maker}</small>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Live Route Telemetry Footer */}
      <footer className="gw-constellation-foot">
        <div className="gw-route-readout">
          <code className="gw-route-ep">POST {activeNode.endpoint}</code>
          <span className="gw-route-arrow" aria-hidden="true">→</span>
          <strong>{activeNode.maker}</strong>
          <small>
            {activeStats?.sampleModel
              ? activeStats.sampleModel
              : activeNode.fallbackModel}
            {activeStats?.modelCount
              ? zh
                ? ` · ${activeStats.modelCount} 款可用`
                : ` · ${activeStats.modelCount} models`
              : ''}
          </small>
        </div>
        <PlaneLink className="gw-route-cta" to="/catalog">
          {zh ? '查看报价' : 'Pricing'}
          <ArrowUpRight size={13} />
        </PlaneLink>
      </footer>
    </div>
  )
}
