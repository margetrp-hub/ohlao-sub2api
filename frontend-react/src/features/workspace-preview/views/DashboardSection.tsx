import { ArrowUpRight, KeyRound, Plus, ShieldCheck, Wallet } from 'lucide-react'
import {
  UiBadge,
  UiButton,
  UiCopyButton,
  UiPanel,
  UiProgress,
  UiSegmentedControl,
} from '@ai-design-system/react/primitives'
import {
  UiChartCard,
  UiEndpointCard,
  UiHeartbeatDot,
  UiStatCard,
  UiTokenBreakdown,
} from '@ai-design-system/react/domain'
import { UiKineticRing, UiSparkAreaChart, UiTrendChart } from '@ai-design-system/react/charts'
import { UiCraftCard, UiMetricBentoCard, UiRollingNumber } from '@ai-design-system/react/kinetic'
import { UiDitherCanvas, UiGlowBorder } from '@ai-design-system/react/effects'
import {
  ENDPOINT_BASE_URL,
  PRICING_GROUPS,
  USAGE_SERIES,
  type LayoutVariant,
  type TimeRangeId,
  type WorkspaceKeyItem,
  type WorkspacePageId,
} from '../mockData'

export interface DashboardSectionProps {
  layout: LayoutVariant
  range: TimeRangeId
  onRangeChange: (next: TimeRangeId) => void
  balanceUsd: number
  bonusUsd: number
  keys: ReadonlyArray<WorkspaceKeyItem>
  onNavigate: (page: WorkspacePageId) => void
  onSelectKey: (keyId: string) => void
  onCopied: (label: string) => void
}

const RANGE_OPTIONS = [
  { value: '24h', label: '今日' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
]

export function DashboardSection({
  layout,
  range,
  onRangeChange,
  balanceUsd,
  bonusUsd,
  keys,
  onNavigate,
  onSelectKey,
  onCopied,
}: DashboardSectionProps) {
  const series = USAGE_SERIES[range]
  const activeKeys = keys.filter((k) => k.active)
  const totalConcurrency = activeKeys.reduce((acc, k) => acc + k.concurrencyNow, 0)
  const maxConcurrency = activeKeys.reduce((acc, k) => acc + k.concurrencyLimit, 0)

  const trendSeries = [
    { label: '总 Tokens (M)', data: series.tokensM, tone: 'accent' as const, area: true },
    { label: '缓存命中 (M)', data: series.cachedM, tone: 'success' as const, dashed: true },
  ]

  const ringSlices = [
    { id: 'cached', label: '缓存命中', value: 60.1, formattedValue: '60.1M', tone: 'success' as const },
    { id: 'fresh', label: '常规输入', value: 3.1, formattedValue: '3.1M', tone: 'accent' as const },
    { id: 'output', label: '模型输出', value: 1.6, formattedValue: '1.6M', tone: 'amber' as const },
  ]

  if (layout === 'b') {
    return (
      <div className="wsp-stack-lg">
        <div className="wsp-bento-12">
          <div className="wsp-col-8">
            <UiGlowBorder intensity="subtle" frame="flush" trigger="hover">
              <UiCraftCard surface="bento" feel="fluid">
                <div className="wsp-stack-md">
                  <div className="wsp-row-between">
                    <div className="wsp-stack-sm">
                      <div className="wsp-row">
                        <span className="wsp-muted">可用余额</span>
                        <UiBadge tone="success" variant="quiet">
                          赠金 ${bonusUsd.toFixed(2)}
                        </UiBadge>
                        <UiHeartbeatDot status="alive" label="18ms" />
                      </div>
                      <div className="wsp-hero-figure">
                        <UiRollingNumber value={`$${balanceUsd.toFixed(2)}`} align="start" />
                      </div>
                    </div>
                    <div className="wsp-row">
                      <UiSegmentedControl
                        size="sm"
                        label="统计周期"
                        options={RANGE_OPTIONS}
                        value={range}
                        onValueChange={(v) => onRangeChange(v as TimeRangeId)}
                      />
                      <UiButton variant="primary" size="sm" onClick={() => onNavigate('purchase')}>
                        <Wallet size={14} />
                        充值
                      </UiButton>
                    </div>
                  </div>
                  <UiTrendChart
                    labels={series.labels}
                    series={trendSeries}
                    height={210}
                    curve="smooth"
                    showGrid
                    showLegend
                    ariaLabel="Token 与缓存命中趋势"
                  />
                </div>
              </UiCraftCard>
            </UiGlowBorder>
          </div>

          <div className="wsp-col-4">
            <UiCraftCard surface="porcelain" feel="crisp" style={{ height: '100%' }}>
              <div className="wsp-stack-md">
                <div className="wsp-row-between">
                  <h3 className="wsp-section-title">缓存收益</h3>
                  <UiBadge tone="success" variant="pill">
                    省 {series.totalSaved}
                  </UiBadge>
                </div>
                <UiKineticRing
                  slices={ringSlices}
                  centerLabel="缓存命中"
                  centerValue={series.cacheHit}
                  centerSub={`${series.totalTokens} Tokens`}
                  feel="fluid"
                />
              </div>
            </UiCraftCard>
          </div>

          <div className="wsp-col-4">
            <UiMetricBentoCard
              label="请求次数"
              value={series.totalRequests}
              delta="+14.2%"
              tone="success"
              sparkline={series.tokensM}
              sparkTone="accent"
              surface="bento"
            />
          </div>
          <div className="wsp-col-4">
            <UiMetricBentoCard
              label="实付消费"
              value={series.totalCost}
              delta={`节省 ${series.totalSaved}`}
              tone="default"
              sparkline={series.costUsd}
              sparkTone="teal"
              surface="bento"
            />
          </div>
          <div className="wsp-col-4">
            <UiMetricBentoCard
              label="实时并发"
              value={`${totalConcurrency} / ${maxConcurrency}`}
              delta={`${activeKeys.length} 个活跃密钥`}
              tone="default"
              sparkline={[2, 4, 3, 6, 8, 5, 7, 4, 6, 5, 4, 4]}
              sparkTone="blue"
              surface="bento"
            />
          </div>

          <div className="wsp-col-7">
            <UiEndpointCard
              name="OHLAO 统一 API 网关"
              baseUrl={ENDPOINT_BASE_URL}
              region="Global Edge"
              status="healthy"
              latencyMs={18}
              modelsCount={42}
              onTest={() => onCopied('网关连通正常 · 18ms')}
              onConfigure={() => onNavigate('keys')}
            />
          </div>

          <div className="wsp-col-5">
            <UiPanel
              title="热门分组倍率"
              actions={
                <UiButton variant="ghost" size="sm" onClick={() => onNavigate('keys')}>
                  管理密钥
                  <ArrowUpRight size={14} />
                </UiButton>
              }
            >
              <div className="wsp-divider-list">
                {PRICING_GROUPS.slice(0, 4).map((g) => (
                  <div key={g.id} className="wsp-row-between">
                    <div className="wsp-stack-sm" style={{ gap: 2 }}>
                      <span style={{ fontSize: 'var(--ui-text-sm)', fontWeight: 500 }}>{g.name}</span>
                      <span className="wsp-muted">{g.cacheHint}</span>
                    </div>
                    <div className="wsp-row">
                      {g.priceChangeTag ? (
                        <UiBadge tone="success" variant="quiet">
                          {g.priceChangeTag}
                        </UiBadge>
                      ) : null}
                      <UiBadge tone="accent" variant="compound" prefix={g.provider} mono>
                        {g.rate}
                      </UiBadge>
                    </div>
                  </div>
                ))}
              </div>
            </UiPanel>
          </div>
        </div>
      </div>
    )
  }

  if (layout === 'c') {
    return (
      <div className="wsp-stack-lg">
        <div className="wsp-row-between">
          <h1 className="wsp-page-title">工作台总览</h1>
          <div className="wsp-row">
            <UiSegmentedControl
              size="sm"
              label="统计周期"
              options={RANGE_OPTIONS}
              value={range}
              onValueChange={(v) => onRangeChange(v as TimeRangeId)}
            />
            <UiButton variant="primary" size="sm" onClick={() => onNavigate('purchase')}>
              充值余额
            </UiButton>
          </div>
        </div>

        <UiGlowBorder intensity="subtle" frame="flush" trigger="hover">
          <div className="wsp-endpoint-bar">
            <div className="wsp-stack-sm" style={{ gap: 2 }}>
              <div className="wsp-row">
                <span className="wsp-muted">API Base URL</span>
                <UiHeartbeatDot status="alive" label="18ms" />
              </div>
              <span className="wsp-endpoint-url">{ENDPOINT_BASE_URL}</span>
            </div>
            <div className="wsp-row">
              <UiCopyButton
                text={ENDPOINT_BASE_URL}
                label="复制地址"
                onCopied={() => onCopied('已复制 API Base URL')}
              />
              <UiButton variant="outline" size="sm" onClick={() => onNavigate('keys')}>
                <KeyRound size={14} />
                API 密钥
              </UiButton>
            </div>
          </div>
        </UiGlowBorder>

        <div className="wsp-kpi-strip">
          <UiStatCard
            variant="strip"
            label="可用余额"
            value={`$${balanceUsd.toFixed(2)}`}
            delta={`赠金 $${bonusUsd.toFixed(2)}`}
            deltaTone="success"
          />
          <UiStatCard
            variant="strip"
            label="请求次数"
            value={series.totalRequests}
            delta="+14.2%"
            deltaTone="success"
          />
          <UiStatCard
            variant="strip"
            label="实付消费"
            value={series.totalCost}
            delta={`省 ${series.totalSaved}`}
            deltaTone="neutral"
          />
          <UiStatCard
            variant="strip"
            label="缓存命中"
            value={series.cacheHit}
            delta={series.totalTokens}
            deltaTone="success"
          />
        </div>

        <UiChartCard
          title="吞吐与缓存趋势"
          controls={
            <UiBadge tone="success" variant="quiet">
              缓存节省 {series.totalSaved}
            </UiBadge>
          }
        >
          <UiTrendChart
            labels={series.labels}
            series={trendSeries}
            height={240}
            curve="smooth"
            showGrid
            showLegend
            ariaLabel="吞吐与缓存趋势"
          />
        </UiChartCard>

        <div className="wsp-grid-2">
          <UiPanel
            title="高频活跃密钥"
            actions={
              <UiButton variant="ghost" size="sm" onClick={() => onNavigate('keys')}>
                全部 {keys.length} 个
              </UiButton>
            }
          >
            <div className="wsp-divider-list">
              {activeKeys.slice(0, 3).map((k) => {
                const grp = PRICING_GROUPS.find((g) => g.id === k.groupId)
                return (
                  <button
                    key={k.id}
                    type="button"
                    className="wsp-list-item"
                    onClick={() => {
                      onSelectKey(k.id)
                      onNavigate('keys')
                    }}
                  >
                    <div className="wsp-row-between">
                      <span style={{ fontWeight: 600, fontSize: 'var(--ui-text-sm)' }}>{k.name}</span>
                      <span className="wsp-mono" style={{ fontSize: 'var(--ui-text-xs)' }}>
                        ${k.todayCostUsd.toFixed(2)}
                      </span>
                    </div>
                    <div className="wsp-row-between">
                      <span className="wsp-muted">{grp?.name}</span>
                      <span className="wsp-muted wsp-num">缓存 {k.cacheHitRate}%</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </UiPanel>

          <UiPanel title="Token 构成">
            <div className="wsp-stack-md">
              <UiTokenBreakdown
                inputTokens={3100000}
                cachedTokens={60100000}
                outputTokens={1600000}
                label="当前周期分布"
              />
              <UiProgress
                label={`并发占用 ${totalConcurrency} / ${maxConcurrency}`}
                value={totalConcurrency}
                max={maxConcurrency}
              />
            </div>
          </UiPanel>
        </div>
      </div>
    )
  }

  // Architecture A: Topbar + Full-width Flush KPI Strip + 70/30 Split
  return (
    <div className="wsp-stack-lg">
      <UiGlowBorder intensity="subtle" frame="flush" trigger="hover">
        <div className="wsp-endpoint-bar">
          <div className="wsp-row" style={{ flexWrap: 'wrap' }}>
            <UiHeartbeatDot status="alive" label="网关正常 · 18ms" />
            <span className="wsp-endpoint-url">{ENDPOINT_BASE_URL}</span>
            <UiCopyButton
              text={ENDPOINT_BASE_URL}
              label="复制"
              onCopied={() => onCopied('已复制 API Base URL')}
            />
          </div>
          <div className="wsp-row">
            <UiSegmentedControl
              size="sm"
              label="统计周期"
              options={RANGE_OPTIONS}
              value={range}
              onValueChange={(v) => onRangeChange(v as TimeRangeId)}
            />
            <UiButton variant="primary" size="sm" onClick={() => onNavigate('keys')}>
              <Plus size={14} />
              新建密钥
            </UiButton>
          </div>
        </div>
      </UiGlowBorder>

      <div className="wsp-kpi-strip">
        <div className="wsp-kpi-cell">
          <div className="wsp-row-between">
            <span className="wsp-muted">请求次数</span>
            <UiBadge tone="success" variant="quiet">
              +14.2%
            </UiBadge>
          </div>
          <div className="wsp-kpi-value">
            <UiRollingNumber value={series.totalRequests} align="start" />
          </div>
          <UiSparkAreaChart data={series.tokensM} height={36} tone="accent" />
        </div>

        <div className="wsp-kpi-cell">
          <div className="wsp-row-between">
            <span className="wsp-muted">Tokens 吞吐</span>
            <UiBadge tone="neutral" variant="quiet">
              42 模型
            </UiBadge>
          </div>
          <div className="wsp-kpi-value">
            <UiRollingNumber value={series.totalTokens} align="start" />
          </div>
          <UiSparkAreaChart data={series.cachedM} height={36} tone="success" />
        </div>

        <div className="wsp-kpi-cell">
          <div className="wsp-row-between">
            <span className="wsp-muted">实付消费</span>
            <UiBadge tone="success" variant="quiet">
              省 {series.totalSaved}
            </UiBadge>
          </div>
          <div className="wsp-kpi-value">
            <UiRollingNumber value={series.totalCost} align="start" />
          </div>
          <UiSparkAreaChart data={series.costUsd} height={36} tone="accent" />
        </div>

        <div className="wsp-kpi-cell">
          <div className="wsp-row-between">
            <span className="wsp-muted">缓存命中率</span>
            <UiBadge tone="success" variant="quiet">
              高命中
            </UiBadge>
          </div>
          <div className="wsp-kpi-value">
            <UiRollingNumber value={series.cacheHit} align="start" />
          </div>
          <div className="wsp-muted wsp-num">
            并发 {totalConcurrency} / {maxConcurrency} · {activeKeys.length} 密钥
          </div>
        </div>
      </div>

      <div className="wsp-split-70-30">
        <div className="wsp-stack-lg">
          <UiChartCard
            title="Tokens 吞吐与缓存命中"
            controls={
              <UiBadge tone="success" variant="quiet">
                缓存节省 {series.totalSaved}
              </UiBadge>
            }
          >
            <UiTrendChart
              labels={series.labels}
              series={trendSeries}
              height={248}
              curve="smooth"
              showGrid
              showLegend
              ariaLabel="Tokens 吞吐与缓存命中"
            />
          </UiChartCard>

          <UiPanel
            title="分组实时倍率"
            actions={
              <UiButton variant="ghost" size="sm" onClick={() => onNavigate('usage')}>
                查看用量明细
                <ArrowUpRight size={14} />
              </UiButton>
            }
          >
            <div className="wsp-divider-list">
              {PRICING_GROUPS.map((g) => (
                <div key={g.id} className="wsp-row-between">
                  <div className="wsp-row">
                    <span style={{ fontWeight: 500, fontSize: 'var(--ui-text-sm)' }}>{g.name}</span>
                    <span className="wsp-muted">{g.cacheHint}</span>
                  </div>
                  <div className="wsp-row">
                    {g.priceChangeTag ? (
                      <UiBadge tone="success" variant="quiet">
                        {g.priceChangeTag}
                      </UiBadge>
                    ) : null}
                    <UiBadge tone="accent" variant="compound" prefix={g.provider} mono>
                      {g.rate}
                    </UiBadge>
                  </div>
                </div>
              ))}
            </div>
          </UiPanel>
        </div>

        <div className="wsp-stack-lg">
          <UiGlowBorder intensity="standard" frame="flush" trigger="always">
            <div className="wsp-wallet-hero">
              <div className="wsp-wallet-dither" aria-hidden="true">
                <UiDitherCanvas mode="bayer" intensity={0.45} />
              </div>
              <div className="wsp-wallet-content">
                <div className="wsp-row-between">
                  <span className="wsp-muted">可用余额</span>
                  <UiBadge tone="accent" variant="quiet">
                    USD
                  </UiBadge>
                </div>
                <div className="wsp-hero-figure">
                  <UiRollingNumber value={`$${balanceUsd.toFixed(2)}`} align="start" />
                </div>
                <div className="wsp-row-between" style={{ fontSize: 'var(--ui-text-xs)' }}>
                  <span className="wsp-muted">赠金钱包</span>
                  <span className="wsp-mono" style={{ fontWeight: 600 }}>
                    ${bonusUsd.toFixed(2)}
                  </span>
                </div>
                <UiButton variant="primary" block onClick={() => onNavigate('purchase')}>
                  <Wallet size={15} />
                  立即充值
                </UiButton>
              </div>
            </div>
          </UiGlowBorder>

          <UiPanel title="账号状态">
            <div className="wsp-stack-md">
              <div className="wsp-row-between">
                <span className="wsp-muted">活跃密钥</span>
                <span className="wsp-num" style={{ fontWeight: 600 }}>
                  {activeKeys.length} / {keys.length}
                </span>
              </div>
              <div className="wsp-row-between">
                <span className="wsp-muted">实时并发</span>
                <span className="wsp-num" style={{ fontWeight: 600 }}>
                  {totalConcurrency} / {maxConcurrency}
                </span>
              </div>
              <div className="wsp-row-between">
                <span className="wsp-muted">IP 白名单覆盖</span>
                <span className="wsp-row wsp-num" style={{ fontWeight: 600 }}>
                  <ShieldCheck size={14} />
                  {keys.filter((k) => k.ipWhitelistEnabled).length} / {keys.length}
                </span>
              </div>
              <UiProgress
                label="并发配额使用"
                value={totalConcurrency}
                max={maxConcurrency}
              />
            </div>
          </UiPanel>
        </div>
      </div>
    </div>
  )
}
