<template>
  <AppLayout>
    <PearlSupportSurface>
    <div class="channel-status-cards-page space-y-6 pb-6">
      <section
        class="pearl-service-shell channel-monitor-cards-shell"
      >
        <header class="pearl-service-header channel-monitor-cards-toolbar">
          <div class="min-w-0">
            <div>
              <p class="pearl-service-eyebrow">CHANNEL HEALTH</p>
              <h1 class="pearl-service-title inline-flex flex-wrap items-center gap-2.5">
                <span>{{ t('nav.channelStatus') }}</span>
                <PearlLiveBars
                  :bars="4"
                  speed="calm"
                  :tone="loadError || dataIsStale ? 'warning' : 'accent'"
                />
              </h1>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span class="pearl-live-dot" :class="loadError || dataIsStale ? 'is-danger' : ''" aria-hidden="true"></span>
              <span v-if="refreshing" class="inline-flex items-center gap-1 text-primary-600 dark:text-primary-300">
                <LoadingSpinner size="sm" />
                {{ t('channelMonitorV2.updating') }}
              </span>
              <span v-else-if="coverage?.data_through">
                {{ t('channelMonitorV2.updatedTo', { time: formatTime(coverage.data_through) }) }}
              </span>
              <span v-else>{{ t(loading ? 'common.loading' : 'channelMonitorV2.status.unknown') }}</span>
              <span v-if="coverage && !coverage.coverage_complete" class="badge badge-warning">
                {{ t('channelMonitorV2.partialCoverage') }}
              </span>
              <span v-if="dataIsStale" class="badge badge-warning">{{ t('channelMonitorV2.history.delayed') }}</span>
            </div>
          </div>

          <div class="pearl-service-actions">
            <button
              type="button"
              class="speed-probe-btn"
              :disabled="speedProbing"
              @click="handleRunSpeedProbe"
            >
              <span aria-hidden="true">⚡</span>
              <span>
                {{
                  speedProbing
                    ? (isZh ? '测速中…' : 'Testing…')
                    : (isZh ? '测测我的网速' : 'Ping Speed')
                }}
              </span>
            </button>
            <ChannelMonitorViewSwitch current="cards" />
            <button
              type="button"
              class="btn btn-secondary btn-icon inline-flex h-9 w-9 items-center justify-center rounded-lg disabled:opacity-50"
              :title="t('common.refresh')"
              :disabled="loading || refreshing"
              @click="handleRefreshAll()"
            >
              <Icon name="refresh" size="sm" :class="loading || refreshing ? 'animate-spin' : ''" />
            </button>
          </div>
        </header>

        <!-- 一键真实 RTT 测速结果展开条（3 轮 /api/v1/public/telemetry/ping + 欧皇段位评级） -->
        <div v-if="speedResult || speedError" class="speed-probe-strip">
          <template v-if="speedResult">
            <div class="flex flex-wrap items-center gap-2.5 min-w-0">
              <span class="speed-tier-pill" :class="`tier-${speedResult.tier}`">
                {{ speedTierLabel(speedResult.tier) }}
              </span>
              <span class="speed-metric-main">
                {{ isZh ? '平均往返延迟' : 'Avg RTT' }}
                <strong>{{ speedResult.avgMs }}ms</strong>
              </span>
              <span class="speed-metric-rounds">
                {{ isZh ? '3 轮实测' : '3 rounds' }}:
                {{ speedResult.rounds.map((v) => `${v}ms`).join(' / ') }}
              </span>
            </div>
            <button
              type="button"
              class="speed-probe-close"
              :aria-label="isZh ? '关闭测速结果' : 'Close speed result'"
              @click="speedResult = null"
            >
              ✕
            </button>
          </template>
          <template v-else-if="speedError">
            <span class="text-xs text-amber-600 dark:text-amber-400">
              {{ isZh ? '本次测速暂未成功，请稍后再试' : 'Speed probe failed, please retry shortly' }}
            </span>
            <button type="button" class="speed-probe-close" @click="speedError = null">✕</button>
          </template>
        </div>

        <div class="pearl-service-filters">
          <div class="tabs inline-flex shrink-0" role="group" :aria-label="t('channelMonitorV2.timeRange')">
            <button
              v-for="option in ranges"
              :key="option.value"
              type="button"
              class="tab !px-2.5 !py-1.5 text-xs"
              :class="filter.range === option.value ? 'tab-active' : ''"
              @click="setRange(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
          <span class="hidden h-5 w-px shrink-0 bg-gray-200 dark:bg-dark-700 sm:block" aria-hidden="true"></span>
          <FilterMultiSelect
            v-model="filter.platforms"
            compact
            :label="t('channelMonitorV2.filters.platform')"
            :all-label="t('channelMonitorV2.filters.allPlatforms')"
            :options="platformOptions"
          />
          <FilterMultiSelect
            v-model="selectedGroupIds"
            compact
            :label="t('channelMonitorV2.filters.group')"
            :all-label="t('channelMonitorV2.filters.allGroups')"
            :options="groupOptions"
          />
          <FilterMultiSelect
            v-model="filter.models"
            compact
            :label="t('channelMonitorV2.filters.model')"
            :all-label="t('channelMonitorV2.filters.allModels')"
            :options="modelOptions"
          />
          <Select
            v-model="groupBy"
            :options="groupByOptions"
            :placeholder="t('channelMonitorV2.groupBy.label')"
            class="w-[9rem] shrink-0"
          />
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0 !px-2 !py-1 text-xs"
            :disabled="!hasDimensionFilter"
            :class="!hasDimensionFilter ? 'opacity-40' : ''"
            @click="clearDimensions"
          >
            {{ t('channelMonitorV2.clearFilters') }}
          </button>
        </div>
      </section>

      <!-- 沿用 Pearl 优雅 4 格丝带：融合全站历史累计总 Tokens / 请求数（不堆砌冗余卡片） -->
      <div v-if="cards.length" class="monitor-overview-ribbon">
        <div class="ribbon-metrics-grid">
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ isZh ? '观测单元' : 'Tracked Units' }}</span>
            <strong class="ribbon-metric-value">{{ overviewStats.total }}</strong>
            <span class="ribbon-metric-sub">{{ cardSections.length }} {{ isZh ? '个平台' : 'platforms' }}</span>
          </div>
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ t('channelMonitorV2.history.status.healthy') }}</span>
            <strong class="ribbon-metric-value text-emerald-600 dark:text-emerald-400">{{ overviewStats.healthy }}</strong>
            <span class="ribbon-metric-sub">{{ overviewStats.healthyRatio }}</span>
          </div>
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ isZh ? '波动与异常' : 'Attention' }}</span>
            <strong
              class="ribbon-metric-value"
              :class="overviewStats.attention > 0 ? 'text-amber-600 dark:text-amber-400' : ''"
            >{{ overviewStats.attention }}</strong>
            <span class="ribbon-metric-sub">{{ overviewStats.attention > 0 ? (isZh ? '建议排查' : 'Needs check') : (isZh ? '运行平稳' : 'All steady') }}</span>
          </div>
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">
              {{
                hasCumulativeStats
                  ? (isZh ? '全站累计服务总量' : 'Cumulative Total')
                  : t('channelMonitorV2.metrics.cacheRate')
              }}
            </span>
            <strong class="ribbon-metric-value">
              {{
                hasCumulativeStats
                  ? formatCompactTokens(telemetryOverview!.cumulative.total_tokens)
                  : overviewStats.avgCacheRate
              }}
            </strong>
            <span class="ribbon-metric-sub">
              <template v-if="hasCumulativeStats">
                {{ formatCompactRequests(telemetryOverview!.cumulative.total_requests) }}
                · {{ t('channelMonitorV2.metrics.cacheRate') }} {{ overviewStats.avgCacheRate }}
              </template>
              <template v-else>{{ bucketLabel }}</template>
            </span>
          </div>
        </div>
        <div class="ribbon-health-bar" aria-hidden="true">
          <span v-if="overviewStats.healthyPct > 0" class="health-healthy" :style="{ width: `${overviewStats.healthyPct}%` }" />
          <span v-if="overviewStats.warningPct > 0" class="health-warning" :style="{ width: `${overviewStats.warningPct}%` }" />
          <span v-if="overviewStats.criticalPct > 0" class="health-critical" :style="{ width: `${overviewStats.criticalPct}%` }" />
          <span v-if="overviewStats.unknownPct > 0" class="health-unknown" :style="{ width: `${overviewStats.unknownPct}%` }" />
        </div>
      </div>

      <!-- Pearl 风格双栏「OHLao AI 天气预报」与「甩锅雷达」双轨对比 -->
      <section
        v-if="telemetryProviders.length"
        class="composition-section telemetry-intelligence-grid"
      >
        <!-- OHLao AI 天气预报（分站域名自动中性化标题） -->
        <article class="pearl-telemetry-panel">
          <header class="telemetry-panel-head">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="telemetry-panel-title">{{ weatherPanelTitle }}</h3>
                <span class="telemetry-meta-pill">
                  {{ isZh ? `近 ${telemetryOverview?.window_minutes || 60} 分钟实测` : `Last ${telemetryOverview?.window_minutes || 60}m` }}
                </span>
              </div>
              <p class="telemetry-panel-sub">
                {{ isZh ? '基于各厂商真实可用率、首字延迟与缓存命中率自动播报' : 'Live forecast derived from observed success rate, TTFT and prompt cache' }}
              </p>
            </div>
          </header>

          <div class="weather-cards-grid">
            <div
              v-for="item in telemetryProviders"
              :key="`weather-${item.provider}`"
              class="telemetry-sub-card weather-item-card"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="weather-emoji" aria-hidden="true">{{ weatherEmoji(item.weather_code) }}</span>
                  <span class="truncate text-xs font-bold text-gray-900 dark:text-white">{{ item.display_name }}</span>
                </div>
                <span class="weather-badge" :class="`weather-${item.weather_code}`">
                  {{ weatherBadgeLabel(item.weather_code) }}
                </span>
              </div>
              <p class="weather-summary">{{ item.weather_summary }}</p>
              <div class="weather-foot">
                <span class="weather-advice">{{ item.weather_advice }}</span>
                <span class="weather-rate tabular-nums">
                  {{ item.sample_count > 0 ? `${item.local_success_rate.toFixed(1)}%` : (isZh ? '待命' : 'Idle') }}
                </span>
              </div>
            </div>
          </div>
        </article>

        <!-- 甩锅雷达双轨对比（官方状态页 vs 本站多池实测） -->
        <article class="pearl-telemetry-panel">
          <header class="telemetry-panel-head">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="telemetry-panel-title">
                  {{ isZh ? '「甩锅雷达」双轨状态对比' : 'Upstream vs Gateway Radar' }}
                </h3>
                <span class="telemetry-meta-pill">
                  {{ isZh ? '每 60s 同步官方状态页' : 'Official status · 60s sync' }}
                </span>
              </div>
              <p class="telemetry-panel-sub">
                {{
                  isZh
                    ? '左侧直采官方 Statuspage，右侧对照本站多池路由实际可用率'
                    : 'Left tracks vendor status pages; right shows actual multi-pool routing availability'
                }}
              </p>
            </div>
            <span v-if="telemetryOverview?.active_pool_count" class="telemetry-pool-pill">
              {{ isZh ? `活跃通道池 ${telemetryOverview.active_pool_count}` : `${telemetryOverview.active_pool_count} Active Pools` }}
            </span>
          </header>

          <div class="radar-rows">
            <div
              v-for="item in telemetryProviders"
              :key="`radar-${item.provider}`"
              class="telemetry-sub-card radar-row-card"
              :class="`verdict-${item.blame_verdict}`"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-bold text-gray-900 dark:text-white">{{ item.display_name }}</span>
                <span class="radar-verdict-pill" :class="`verdict-${item.blame_verdict}`">
                  {{ blameVerdictLabel(item.blame_verdict) }}
                </span>
              </div>

              <div class="radar-dual-grid">
                <a
                  :href="item.official_page_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="radar-track-box"
                  :title="item.official_description"
                >
                  <span class="radar-track-label">{{ isZh ? '上游官方' : 'Vendor Official' }}</span>
                  <span class="radar-track-val" :class="`official-${item.official_status}`">
                    <i class="radar-dot" aria-hidden="true" />
                    {{ officialStatusLabel(item.official_status) }}
                  </span>
                </a>

                <div class="radar-track-box">
                  <span class="radar-track-label">{{ isZh ? '本站多池网关' : 'Local Multi-Pool' }}</span>
                  <span class="radar-track-val" :class="`local-${item.local_status}`">
                    <i class="radar-dot" aria-hidden="true" />
                    {{ localStatusLabel(item.local_status) }}
                    <template v-if="item.sample_count > 0">
                      · {{ item.local_success_rate.toFixed(1) }}%
                    </template>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </article>
      </section>

      <section v-if="loadError" class="composition-section composition-wide card flex flex-wrap items-center justify-between gap-3 border-amber-300 p-4" role="alert">
        <p class="text-sm">{{ t(cards.length ? 'channelMonitorV2.refreshFailed' : 'channelMonitorV2.refreshFailedEmpty') }}</p>
        <button type="button" class="btn btn-secondary" :disabled="loading || refreshing" @click="reload(false)">{{ t('common.tryAgain') }}</button>
      </section>

      <div v-if="cards.length" class="composition-section monitor-history-legend flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500 dark:text-gray-400">
        <span v-for="state in healthStates" :key="state" class="inline-flex items-center gap-1.5">
          <span class="status-dot" :class="`health-${state}`" aria-hidden="true"></span>{{ t(`channelMonitorV2.history.status.${state}`) }}
        </span>
        <details class="ml-auto w-full sm:w-auto">
          <summary class="cursor-pointer select-none text-[11px] font-medium text-[var(--accent)]">
            {{ isZh ? '统计口径与可用性说明' : 'Methodology & notice' }}
          </summary>
          <div class="mt-2 space-y-1 text-xs">
            <p>{{ t('channelMonitorV2.history.explanation', { warning: formatPercent(1 - outcomeThresholds.warning), critical: formatPercent(1 - outcomeThresholds.critical) }) }}</p>
            <p class="font-medium text-gray-700 dark:text-gray-200">{{ t('channelMonitorV2.history.availabilityUnverified') }}</p>
          </div>
        </details>
      </div>

      <section v-if="loading && !cards.length" class="composition-section composition-wide space-y-3" role="status" :aria-label="t('common.loading')">
        <div class="pearl-loading-block h-5 w-28" aria-hidden="true" />
        <div class="pearl-service-grid platform-card-grid" aria-hidden="true">
          <div v-for="index in 6" :key="index" class="monitor-card pearl-monitor-card p-4 space-y-5">
            <div class="flex justify-between gap-4"><span class="pearl-loading-block h-5 w-32" /><span class="pearl-loading-block h-5 w-12" /></div>
            <div class="grid grid-cols-3 gap-3"><span v-for="metric in 3" :key="metric" class="pearl-loading-block h-12" /></div>
            <div class="pearl-loading-block h-14" />
            <div class="pearl-loading-block h-3 w-2/3" />
          </div>
        </div>
      </section>

      <section v-else-if="cardSections.length" class="composition-section space-y-6">
        <section v-for="section in cardSections" :key="section.platform" class="space-y-3">
          <header class="platform-section-header">
            <span class="platform-icon-well">
              <ProviderIcon :provider="section.platform" :size="18" class="shrink-0 text-gray-700 dark:text-gray-200" />
            </span>
            <h2 class="platform-section-title">{{ section.label }}</h2>
            <span class="platform-count-pill">{{ section.cards.length }}</span>
            <span class="platform-section-rule" aria-hidden="true"></span>
          </header>
          <div class="pearl-service-grid platform-card-grid pearl-stagger">
            <article
              v-for="card in section.cards"
              :key="card.key"
              class="monitor-card pearl-monitor-card"
              :data-status="outcomeStatus(card.row.metrics, card.row.health)"
            >
              <div class="monitor-card-head">
                <div class="min-w-0">
                  <h2 class="truncate text-base font-bold text-gray-900 dark:text-white" :title="card.title">{{ card.title }}</h2>
                  <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                    <p class="min-w-0 truncate" :title="card.subtitle">{{ card.subtitle }}</p>
                    <span
                      v-if="card.multiplier != null"
                      class="monitor-multiplier-pill"
                    >
                      {{ t('channelMonitorV2.multiplier', { value: formatMultiplier(card.multiplier) }) }}
                    </span>
                    <button
                      v-if="resolveCardVerification(card.row)"
                      type="button"
                      class="monitor-verify-pill"
                      :class="resolveCardVerification(card.row)!.verified ? 'is-verified' : 'is-attention'"
                      :title="isZh ? '点击查看近 1 小时协议硬特征被动验真报告' : 'Inspect passive protocol verification report'"
                      @click="openVerificationModal(card)"
                    >
                      <span>{{ resolveCardVerification(card.row)!.verified ? '✓' : '!' }}</span>
                      <span>
                        {{
                          resolveCardVerification(card.row)!.verified
                            ? (isZh ? 'Verified · 特征一致' : 'Verified')
                            : (isZh ? '特征待复核' : 'Check')
                        }}
                      </span>
                    </button>
                  </div>
                </div>
                <div class="monitor-card-status-col">
                  <span
                    class="shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold inline-flex items-center gap-1"
                    :class="`monitor-status-badge monitor-status-${outcomeStatus(card.row.metrics, card.row.health)}`"
                    :title="outcomeTooltip(card.row.metrics, card.row.health)"
                  >
                    <i class="status-badge-dot" aria-hidden="true" />
                    {{ t(`channelMonitorV2.history.status.${outcomeStatus(card.row.metrics, card.row.health)}`) }}
                  </span>
                  <span class="monitor-window-tag">{{ t('channelMonitorV2.history.window', { range: t(`channelMonitorV2.ranges.${loadedRange}`) }) }}</span>
                </div>
              </div>

              <div class="monitor-rate-panel">
                <div class="monitor-rate-cell" :title="outcomeTooltip(card.row.metrics, card.row.health)">
                  <p class="monitor-rate-label">{{ t('channelMonitorV2.history.filteredSuccessRate') }}</p>
                  <p class="mt-1 text-2xl font-black tracking-tight" :class="`monitor-value-${outcomeStatus(card.row.metrics, card.row.health)}`">{{ filteredSuccessRate(card.row.metrics, card.row.health) }}</p>
                </div>
                <div class="monitor-rate-cell monitor-rate-cell-observed" :title="t('channelMonitorV2.history.outcomeExplanation')">
                  <p class="monitor-rate-label">{{ t('channelMonitorV2.history.allRequestSuccessRate') }}</p>
                  <p class="monitor-observed-value mt-1 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">{{ successRate(card.row.metrics, card.row.health) }}</p>
                </div>
              </div>

              <div
                class="monitor-telemetry-strip grid gap-2"
                :class="showThroughput ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'"
              >
                <div class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.avgTtft') }}</p>
                  <p class="metric-value">{{ formatMs(card.row.metrics.ttft.avg_ms) }}</p>
                </div>
                <div class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.avgDuration') }}</p>
                  <p class="metric-value">{{ formatMs(card.row.metrics.duration.avg_ms) }}</p>
                </div>
                <div v-if="showThroughput" class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.metrics.tps') }}</p>
                  <p class="metric-value">{{ formatTps(card.row.metrics.tpm) }}</p>
                </div>
                <div class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.metrics.cacheRate') }}</p>
                  <p class="metric-value">{{ formatPercent(card.row.metrics.cache_rate) }}</p>
                </div>
              </div>

              <div class="monitor-timeline-box">
                <div class="mb-2 flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="truncate">{{ t('channelMonitorV2.history.timeline') }}</span>
                    <div class="card-chart-switch" role="group" :aria-label="isZh ? '切换视图模式' : 'Switch chart mode'">
                      <button
                        type="button"
                        class="chart-switch-btn"
                        :class="{ 'is-active': getCardChartMode(card.key) === 'bars' }"
                        @click="setCardChartMode(card.key, 'bars')"
                      >
                        {{ isZh ? '柱条' : 'Bars' }}
                      </button>
                      <button
                        type="button"
                        class="chart-switch-btn"
                        :class="{ 'is-active': getCardChartMode(card.key) === 'ttft' }"
                        @click="setCardChartMode(card.key, 'ttft')"
                      >
                        TTFT
                      </button>
                      <button
                        v-if="showThroughput"
                        type="button"
                        class="chart-switch-btn"
                        :class="{ 'is-active': getCardChartMode(card.key) === 'tps' }"
                        @click="setCardChartMode(card.key, 'tps')"
                      >
                        TPS
                      </button>
                    </div>
                  </div>
                  <span class="monitor-bucket-pill tabular-nums shrink-0">{{ bucketLabel }}</span>
                </div>

                <!-- 默认保留原历史状态柱条（100% 兼容既有契约） -->
                <div
                  v-if="getCardChartMode(card.key) === 'bars'"
                  class="timeline-grid"
                  :style="{ '--timeline-count': timelineSlots(card.row.buckets).length }"
                  :aria-label="t('channelMonitorV2.timelineAria', { name: card.title })"
                >
                  <span
                    v-for="(slot, index) in timelineSlots(card.row.buckets)"
                    :key="slot.key"
                    class="timeline-cell"
                    :style="{ '--timeline-index': index }"
                    :title="timelineSlotTooltip(slot)"
                    :tabindex="slot.bucket ? 0 : undefined"
                  >
                    <span
                      :key="card.timelineKey"
                      class="timeline-bar"
                      :class="`health-${outcomeStatus(slot.bucket?.metrics, slot.bucket?.health)}`"
                      :style="{ height: monitorBarHeight(outcomeStatus(slot.bucket?.metrics, slot.bucket?.health)) }"
                      aria-hidden="true"
                    ></span>
                  </span>
                </div>

                <!-- 真实桶数据驱动的 TTFT / TPS 迷你心电图 -->
                <div v-else class="sparkline-box">
                  <template v-if="buildCardSparkline(card.row.buckets, getCardChartMode(card.key) as 'ttft' | 'tps').hasData">
                    <svg viewBox="0 0 240 36" preserveAspectRatio="none" class="sparkline-svg">
                      <path
                        :d="buildCardSparkline(card.row.buckets, getCardChartMode(card.key) as 'ttft' | 'tps').areaPath"
                        class="sparkline-area"
                        :class="`mode-${getCardChartMode(card.key)}`"
                      />
                      <path
                        :d="buildCardSparkline(card.row.buckets, getCardChartMode(card.key) as 'ttft' | 'tps').linePath"
                        class="sparkline-line"
                        :class="`mode-${getCardChartMode(card.key)}`"
                      />
                    </svg>
                    <span class="sparkline-peak-tag">
                      {{ buildCardSparkline(card.row.buckets, getCardChartMode(card.key) as 'ttft' | 'tps').summaryLabel }}
                    </span>
                  </template>
                  <span v-else class="sparkline-empty">
                    {{ isZh ? '当前时间窗口暂无足够采样点' : 'Insufficient samples in window' }}
                  </span>
                </div>

                <div class="mt-2 flex items-center justify-between gap-2 font-mono text-[10.5px] text-gray-400 dark:text-gray-500">
                  <span>{{ card.startLabel }}</span>
                  <span>{{ card.endLabel }}</span>
                </div>
              </div>
            </article>
          </div>
        </section>
      </section>

      <section v-else-if="!loadError" class="composition-section card flex min-h-[320px] items-center justify-center text-center">
        <div class="max-w-md px-4">
          <Icon name="chart" size="lg" class="mx-auto text-gray-300 dark:text-dark-500" />
          <h2 class="mt-3 text-base font-semibold text-gray-700 dark:text-gray-200">{{ t('channelMonitorV2.empty.title') }}</h2>
          <p class="mt-1 text-sm text-gray-400 dark:text-dark-400">{{ t('channelMonitorV2.empty.description') }}</p>
          <div class="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button v-if="hasDimensionFilter" type="button" class="btn btn-secondary btn-sm" @click="clearDimensions">
              {{ t('channelMonitorV2.clearFilters') }}
            </button>
            <RouterLink to="/catalog" class="btn btn-primary btn-sm">
              {{ isZh ? '浏览模型广场与分组' : 'Browse Model Plaza' }}
            </RouterLink>
            <RouterLink to="/keys" class="btn btn-ghost btn-sm">
              {{ isZh ? '管理 API 密钥' : 'Manage API Keys' }}
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- 底部原生 SSE 匿名「Token 洪流」实时示波器 -->
      <MonitorSseOscilloscope />

      <!-- 隐藏黑客帝国极客模式（键入 ↑↑↓↓←→←→BA 激活，ESC 退出） -->
      <MatrixRainOverlay />
    </div>

    <!-- 「真身验钞机」协议硬特征被动核验报告弹窗 -->
    <Teleport to="body">
      <div
        v-if="verificationDialog"
        class="verify-modal-backdrop"
        role="dialog"
        aria-modal="true"
        @click.self="verificationDialog = null"
      >
        <div class="verify-modal-card">
          <header class="verify-modal-head">
            <div class="min-w-0">
              <p class="verify-modal-eyebrow">PASSIVE PROTOCOL VERIFICATION</p>
              <h3 class="verify-modal-title truncate">{{ verificationDialog.title }}</h3>
              <p class="verify-modal-sub">{{ verificationDialog.subtitle }}</p>
            </div>
            <button
              type="button"
              class="verify-modal-close"
              :aria-label="isZh ? '关闭弹窗' : 'Close'"
              @click="verificationDialog = null"
            >
              ✕
            </button>
          </header>

          <div class="verify-modal-body">
            <div class="verify-verdict-banner" :class="verificationDialog.report.verified ? 'is-verified' : 'is-warn'">
              <strong>
                {{
                  verificationDialog.report.verified
                    ? (isZh ? '✓ 被动特征核验通过 · 响应模型与声明一致' : '✓ Passive Verification Passed')
                    : (isZh ? '! 监测到少量响应模型声明偏差，建议关注' : '! Model Declaration Variance Detected')
                }}
              </strong>
              <span>
                {{
                  isZh
                    ? `统计范围：近 ${telemetryOverview?.window_minutes || 60} 分钟真实请求（${verificationDialog.report.sample_count.toLocaleString()} 条）`
                    : `Observed over last ${telemetryOverview?.window_minutes || 60}m (${verificationDialog.report.sample_count.toLocaleString()} requests)`
                }}
              </span>
            </div>

            <div class="verify-metrics-grid">
              <div class="verify-metric-box">
                <span>{{ isZh ? '模型指纹一致率' : 'Model Match Rate' }}</span>
                <strong>{{ verificationDialog.report.model_match_rate.toFixed(2) }}%</strong>
                <small>
                  {{ isZh ? '核验样本' : 'Checked' }}: {{ verificationDialog.report.checked_count.toLocaleString() }}
                  / {{ isZh ? '偏差' : 'Mismatch' }}: {{ verificationDialog.report.mismatch_count }}
                </small>
              </div>
              <div class="verify-metric-box">
                <span>{{ isZh ? 'Prompt Cache 命中率' : 'Prompt Cache Hit' }}</span>
                <strong>{{ verificationDialog.report.cache_hit_rate.toFixed(1) }}%</strong>
                <small>{{ isZh ? '真实读取缓存占比' : 'Requests with cache_read > 0' }}</small>
              </div>
              <div class="verify-metric-box">
                <span>{{ isZh ? 'UltraFast / Priority 比例' : 'UltraFast / Priority' }}</span>
                <strong>{{ verificationDialog.report.ultrafast_rate.toFixed(1) }}%</strong>
                <small>{{ isZh ? '高速服务档位生效占比' : 'Priority / fast service tier share' }}</small>
              </div>
              <div class="verify-metric-box">
                <span>{{ isZh ? '非截断完整输出率' : 'Complete Output Rate' }}</span>
                <strong>{{ verificationDialog.report.stream_complete_rate.toFixed(1) }}%</strong>
                <small>
                  TTFT {{ verificationDialog.report.avg_ttft_ms > 0 ? formatMs(verificationDialog.report.avg_ttft_ms) : '-' }}
                  · {{ verificationDialog.report.avg_tps > 0 ? `${verificationDialog.report.avg_tps.toFixed(1)} tok/s` : '-' }}
                </small>
              </div>
            </div>

            <p class="verify-modal-footnote">
              {{
                isZh
                  ? '说明：以上数据全部由网关在真实用户请求链路中被动采集并聚合（检验上游返回模型声明、缓存读取令牌、服务档位与完整吐字），不消耗额外探针费用，杜绝伪造结果。'
                  : 'All indicators are passively aggregated from live gateway usage logs (upstream model declaration, cache read tokens, service tier, and non-empty completions).'
              }}
            </p>
          </div>
        </div>
      </div>
    </Teleport>
    </PearlSupportSurface>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlSupportSurface from '@/ui/pearl/components/overview/PearlSupportSurface.vue'
import PearlLiveBars from '@/ui/pearl/components/primitives/PearlLiveBars.vue'
import Icon from '@/components/icons/Icon.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Select from '@/components/common/Select.vue'
import FilterMultiSelect from '@/features/channel-monitor-v2/FilterMultiSelect.vue'
import ChannelMonitorViewSwitch from '@/components/user/monitor/ChannelMonitorViewSwitch.vue'
import ProviderIcon from '@/components/user/monitor/ProviderIcon.vue'
import MonitorSseOscilloscope from '@/features/channel-monitor-v2/MonitorSseOscilloscope.vue'
import MatrixRainOverlay from '@/features/channel-monitor-v2/MatrixRainOverlay.vue'
import {
  monitorBarHeight,
  monitorSuccessRate,
  monitorFilteredSuccessRate,
  monitorOutcomeStatus,
  monitorOutcomeThresholds,
  monitorDataIsStale,
  monitorTimelineKey,
} from '@/features/channel-monitor-v2/monitorPresentation'
import { monitorDataKey } from '@/features/channel-monitor-v2/useMonitorData'
import { usePublicTelemetryHealth } from '@/composables/usePublicTelemetryHealth'
import {
  runSpeedProbe,
  type PublicTelemetryVerification,
  type SpeedProbeResult,
} from '@/api/publicTelemetry'
import { userGroupsAPI } from '@/api/groups'
import type { Group } from '@/types'
import type {
  HealthState,
  MonitorHealth,
  MonitorMatrixBucket,
  MonitorMatrixGroupBy,
  MonitorMatrixRow,
  MonitorMetric,
  MonitorRange,
} from '@/api/channelMonitorV2'
import {
  formatLatencyPrivacy,
  formatMonitorMs,
  formatMonitorPercent,
  formatMonitorTokensPerSecond,
} from '@/features/channel-monitor-v2/monitorFormat'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { isChannelMonitorThroughputHidden } from '@/utils/featureFlags'

type CardView = {
  key: string
  title: string
  subtitle: string
  multiplier: number | null
  startLabel: string
  endLabel: string
  timelineKey: string
  row: MonitorMatrixRow
}
type CardSection = { platform: string; label: string; cards: CardView[] }
type CardChartMode = 'bars' | 'ttft' | 'tps'

const PLATFORM_ORDER = ['openai', 'anthropic', 'gemini', 'grok']

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const authStore = useAuthStore()
const appStore = useAppStore()
const { overview: telemetryOverview, refresh: refreshTelemetryOverview } = usePublicTelemetryHealth()

const healthStates: HealthState[] = ['healthy', 'warning', 'critical', 'unknown']
const isAdmin = computed(() => authStore.isAdmin)
const showThroughput = computed(() => isAdmin.value || !isChannelMonitorThroughputHidden())

const isSubsiteHost = computed(() => {
  const injected =
    typeof window !== 'undefined'
      ? (window as unknown as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__
      : undefined
  return Boolean(appStore?.isSubsite || appStore?.cachedPublicSettings?.is_subsite || injected?.is_subsite)
})

const weatherPanelTitle = computed(() => {
  if (!isZh.value) {
    return isSubsiteHost.value ? 'AI Channel Weather Forecast' : 'OHLao AI Weather Forecast'
  }
  if (isSubsiteHost.value) {
    const brand = String(appStore?.siteName || '').trim()
    return brand ? `${brand} AI 通道天气预报` : 'AI 通道天气预报'
  }
  return 'OHLao AI 天气预报'
})

const ranges = computed(() => [
  { value: '90m' as MonitorRange, label: t('channelMonitorV2.ranges.90m') },
  { value: '24h' as MonitorRange, label: t('channelMonitorV2.ranges.24h') },
  { value: '7d' as MonitorRange, label: t('channelMonitorV2.ranges.7d') },
  { value: '30d' as MonitorRange, label: t('channelMonitorV2.ranges.30d') },
])
const groupByOptions = computed(() => [
  { value: 'platform_group' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformGroup') },
  { value: 'platform' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platform') },
  { value: 'platform_model' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformModel') },
  { value: 'platform_group_model' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformGroupModel') },
])

const {
  filter, groupBy, loadedRange, snapshot, matrix, loading, refreshing, loadError, lastCheckedAt,
  hasDimensionFilter, platformOptions, groupOptions, modelOptions, selectedGroupIds, reload,
} = inject(monitorDataKey)!

const matrixRows = computed(() => matrix.value?.items || [])
const groupDefaultRates = ref<Record<number, number>>({})
const userGroupRates = ref<Record<number, number>>({})
const groupRatesLoaded = ref(false)
const cardChartModes = ref<Record<string, CardChartMode>>({})
const speedProbing = ref(false)
const speedResult = ref<SpeedProbeResult | null>(null)
const speedError = ref<string | null>(null)
const verificationDialog = ref<{
  title: string
  subtitle: string
  report: PublicTelemetryVerification
} | null>(null)

const coverage = computed(() => snapshot.value?.coverage || null)
const dataIsStale = computed(() => monitorDataIsStale(coverage.value, snapshot.value?.config?.refresh_interval_seconds, lastCheckedAt.value))
const outcomeThresholds = computed(() => monitorOutcomeThresholds(snapshot.value?.config?.health_thresholds || matrixRows.value[0]?.health.thresholds))

const hasCumulativeStats = computed(() => {
  const c = telemetryOverview.value?.cumulative
  return Boolean(c && (c.total_tokens > 0 || c.total_requests > 0))
})

const telemetryProviders = computed(() => telemetryOverview.value?.providers || [])

const cards = computed<CardView[]>(() => {
  const rows = matrixRows.value.filter((row) => groupBy.value.startsWith('platform_group') ? row.group_id != null && Number(row.group_id) > 0 : true)
  return rows.map((row) => {
    const title = row.group_name || row.model || platformLabel(row.platform)
    const subtitleParts = [platformLabel(row.platform)]
    if (row.model && row.model !== title) subtitleParts.push(row.model)
    return {
      key: `${row.platform}:${row.group_id || ''}:${row.model || ''}`,
      title,
      subtitle: subtitleParts.filter(Boolean).join(' / '),
      multiplier: resolveMultiplier(row),
      startLabel: formatTime(timelineSlotStart(row.buckets)),
      endLabel: formatTime(timelineSlotEnd(row.buckets)),
      timelineKey: monitorTimelineKey(row.buckets, { warning_error_rate: outcomeThresholds.value.warning, critical_error_rate: outcomeThresholds.value.critical }),
      row,
    }
  }).sort((left, right) => {
    if (left.multiplier !== right.multiplier) return (left.multiplier ?? Infinity) - (right.multiplier ?? Infinity)
    return left.title.localeCompare(right.title, locale.value, { numeric: true }) || left.key.localeCompare(right.key)
  })
})

const cardSections = computed<CardSection[]>(() => {
  const sections = new Map<string, CardView[]>()
  for (const card of cards.value) {
    const platform = card.row.platform || 'unknown'
    const section = sections.get(platform)
    if (section) section.push(card)
    else sections.set(platform, [card])
  }
  return Array.from(sections, ([platform, sectionCards]) => ({
    platform,
    label: platformLabel(platform),
    cards: sectionCards,
  })).sort((a, b) => platformSortKey(a.platform) - platformSortKey(b.platform) || a.label.localeCompare(b.label))
})

const bucketLabel = computed(() => {
  const seconds = coverage.value?.bucket_seconds || 0
  if (seconds >= 86400) return t('channelMonitorV2.bucket.days', { count: Math.round(seconds / 86400) })
  if (seconds >= 3600) return t('channelMonitorV2.bucket.hours', { count: Math.round(seconds / 3600) })
  return t('channelMonitorV2.bucket.minutes', { count: Math.max(1, Math.round(seconds / 60)) })
})

const overviewStats = computed(() => {
  const list = cards.value
  const total = list.length
  let healthy = 0
  let warning = 0
  let critical = 0
  let unknown = 0
  let cacheSum = 0
  let cacheCount = 0
  for (const card of list) {
    const status = outcomeStatus(card.row.metrics, card.row.health)
    if (status === 'healthy') healthy++
    else if (status === 'warning') warning++
    else if (status === 'critical') critical++
    else unknown++
    const rate = card.row.metrics?.cache_rate
    if (typeof rate === 'number' && Number.isFinite(rate)) {
      cacheSum += rate
      cacheCount++
    }
  }
  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 1000) / 10 : 0)
  return {
    total,
    healthy,
    warning,
    critical,
    unknown,
    attention: warning + critical,
    healthyRatio: total > 0 ? `${Math.round((healthy / total) * 100)}%` : '0%',
    avgCacheRate: cacheCount > 0 ? formatMonitorPercent(cacheSum / cacheCount) : '-',
    healthyPct: pct(healthy),
    warningPct: pct(warning),
    criticalPct: pct(critical),
    unknownPct: pct(unknown),
  }
})

function handleRefreshAll() {
  void reload()
  void refreshTelemetryOverview(true)
}

async function handleRunSpeedProbe() {
  if (speedProbing.value) return
  speedProbing.value = true
  speedError.value = null
  try {
    speedResult.value = await runSpeedProbe(3)
  } catch (err: unknown) {
    speedResult.value = null
    speedError.value = err instanceof Error ? err.message : 'probe_failed'
  } finally {
    speedProbing.value = false
  }
}

function speedTierLabel(tier: SpeedProbeResult['tier']): string {
  if (tier === 'godspeed') return isZh.value ? '🏆 光速欧皇' : '🏆 Godspeed'
  if (tier === 'steady') return isZh.value ? '⚡ 稳健选手' : '⚡ Steady'
  return isZh.value ? '🐢 龟速警告' : '🐢 High Latency'
}

function weatherEmoji(code: string): string {
  switch (code) {
    case 'sunny': return '☀️'
    case 'breeze': return '🍃'
    case 'cloudy': return '⛅'
    case 'storm': return '⛈️'
    default: return '🌤️'
  }
}

function weatherBadgeLabel(code: string): string {
  if (!isZh.value) {
    switch (code) {
      case 'sunny': return 'Clear Sky'
      case 'breeze': return 'Fast Breeze'
      case 'cloudy': return 'Partly Cloudy'
      case 'storm': return 'Storm Alert'
      default: return 'Calm'
    }
  }
  switch (code) {
    case 'sunny': return '晴空万里'
    case 'breeze': return '微风疾行'
    case 'cloudy': return '局部多云'
    case 'storm': return '雷雨避险'
    default: return '云淡风轻'
  }
}

function officialStatusLabel(status: string): string {
  if (!isZh.value) {
    switch (status) {
      case 'operational': return 'Operational'
      case 'degraded': return 'Degraded'
      case 'major_outage': return 'Major Outage'
      default: return 'Syncing'
    }
  }
  switch (status) {
    case 'operational': return '官方正常'
    case 'degraded': return '官方波动'
    case 'major_outage': return '官方故障'
    default: return '同步中'
  }
}

function localStatusLabel(status: string): string {
  if (!isZh.value) {
    switch (status) {
      case 'healthy': return 'Healthy'
      case 'degraded': return 'Degraded'
      case 'outage': return 'Outage'
      default: return 'Standby'
    }
  }
  switch (status) {
    case 'healthy': return '多池全绿'
    case 'degraded': return '备池调优'
    case 'outage': return '紧急切池'
    default: return '热备待命'
  }
}

function blameVerdictLabel(verdict: string): string {
  if (!isZh.value) {
    switch (verdict) {
      case 'official_issue_routed': return 'Vendor issue · Auto-routed'
      case 'official_issue_impacted': return 'Vendor outage impacting'
      case 'local_degraded': return 'Gateway tuning'
      case 'idle': return 'Standby'
      default: return 'Dual Green'
    }
  }
  switch (verdict) {
    case 'official_issue_routed': return '非本站故障 · 已平滑切备池'
    case 'official_issue_impacted': return '上游官方故障波及'
    case 'local_degraded': return '局部波动 · 调度中'
    case 'idle': return '全池热备待命'
    default: return '双轨一致 · 全绿'
  }
}

function normalizePlatformKey(raw: string): string {
  const s = String(raw || '').toLowerCase()
  if (s.includes('openai') || s.includes('codex') || s.includes('gpt')) return 'openai'
  if (s.includes('anthropic') || s.includes('claude') || s.includes('kiro')) return 'anthropic'
  if (s.includes('gemini') || s.includes('google') || s.includes('vertex')) return 'gemini'
  return 'other'
}

function resolveCardVerification(row: MonitorMatrixRow): PublicTelemetryVerification | null {
  const ov = telemetryOverview.value
  if (!ov) return null
  if (row.group_id != null && Number(row.group_id) > 0) {
    const groupVer = ov.group_verification?.[String(row.group_id)]
    if (groupVer && groupVer.sample_count > 0) {
      return groupVer
    }
  }
  const pKey = normalizePlatformKey(row.platform)
  const platVer = ov.verification?.[pKey]
  if (platVer && platVer.sample_count > 0) {
    return platVer
  }
  return null
}

function openVerificationModal(card: CardView) {
  const report = resolveCardVerification(card.row)
  if (!report) return
  verificationDialog.value = {
    title: card.title,
    subtitle: card.subtitle,
    report,
  }
}

function getCardChartMode(cardKey: string): CardChartMode {
  return cardChartModes.value[cardKey] || 'bars'
}

function setCardChartMode(cardKey: string, mode: CardChartMode) {
  cardChartModes.value = { ...cardChartModes.value, [cardKey]: mode }
}

function buildCardSparkline(buckets: MonitorMatrixBucket[], mode: 'ttft' | 'tps') {
  const slots = timelineSlots(buckets)
  const points: Array<{ index: number; value: number }> = []
  slots.forEach((slot, idx) => {
    const m = slot.bucket?.metrics
    if (!m) return
    if (mode === 'ttft') {
      const val = m.ttft?.avg_ms ?? m.ttft?.p50_ms
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        points.push({ index: idx, value: val })
      }
    } else {
      const tpm = m.tpm
      if (typeof tpm === 'number' && Number.isFinite(tpm) && tpm > 0) {
        points.push({ index: idx, value: tpm / 60 })
      }
    }
  })

  if (points.length < 2) {
    return { hasData: false, linePath: '', areaPath: '', summaryLabel: '' }
  }

  const width = 240
  const height = 36
  const padY = 4
  const totalSlots = Math.max(1, slots.length - 1)
  const values = points.map((p) => p.value)
  const minVal = Math.min(...values)
  const maxVal = Math.max(...values)
  const span = Math.max(1, maxVal - minVal)

  const coords = points.map((p) => {
    const x = Math.round((p.index / totalSlots) * width * 10) / 10
    const normalized = (p.value - minVal) / span
    const y = Math.round((height - padY - normalized * (height - padY * 2)) * 10) / 10
    return { x, y }
  })

  const linePath = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' ')
  const first = coords[0]
  const last = coords[coords.length - 1]
  const areaPath = `${linePath} L${last.x},${height} L${first.x},${height} Z`

  const summaryLabel =
    mode === 'ttft'
      ? `min ${formatMs(minVal)} · max ${formatMs(maxVal)}`
      : `avg ${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)} tok/s`

  return { hasData: true, linePath, areaPath, summaryLabel }
}

function formatCompactTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return '0 Tokens'
  if (tokens >= 1_000_000_000) return `${(tokens / 1_000_000_000).toFixed(2)}B Tokens`
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M Tokens`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K Tokens`
  return `${tokens.toLocaleString()} Tokens`
}

function formatCompactRequests(reqs: number): string {
  if (!Number.isFinite(reqs) || reqs <= 0) return isZh.value ? '0 次调用' : '0 reqs'
  if (isZh.value) {
    if (reqs >= 100_000_000) return `累计 ${(reqs / 100_000_000).toFixed(2)} 亿次`
    if (reqs >= 10_000) return `累计 ${(reqs / 10_000).toFixed(1)} 万次`
    return `累计 ${reqs.toLocaleString()} 次`
  }
  if (reqs >= 1_000_000) return `${(reqs / 1_000_000).toFixed(2)}M reqs`
  if (reqs >= 1_000) return `${(reqs / 1_000).toFixed(1)}K reqs`
  return `${reqs.toLocaleString()} reqs`
}

function setRange(value: MonitorRange) { filter.value.range = value }
function clearDimensions() { filter.value = { ...filter.value, platforms: [], groupIds: [], models: [] } }
function successRate(metrics: MonitorMatrixRow['metrics'], health: MonitorHealth) {
  const rate = monitorSuccessRate(metrics, health)
  return rate == null ? '-' : formatMonitorPercent(rate)
}
function filteredSuccessRate(metrics: MonitorMetric, health: MonitorHealth) {
  const rate = monitorFilteredSuccessRate(metrics, health)
  return rate == null ? '-' : formatMonitorPercent(rate)
}
function formatPercent(value: number) { return formatMonitorPercent(value) }
function formatMs(value: number | null | undefined) { return formatMonitorMs(value) }
function formatTps(value: number | null | undefined) { return formatMonitorTokensPerSecond(value) }
function resolveMultiplier(row: MonitorMatrixRow): number | null {
  const groupId = Number(row.group_id)
  if (!Number.isInteger(groupId) || groupId <= 0) return null
  const value = userGroupRates.value[groupId] ?? groupDefaultRates.value[groupId]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function formatMultiplier(value: number) {
  return `${new Intl.NumberFormat(locale.value || undefined, { maximumFractionDigits: 3 }).format(value)}x`
}
async function loadGroupRates() {
  if (groupRatesLoaded.value) return
  try {
    const [groups, overrides] = await Promise.all([
      userGroupsAPI.getAvailable(),
      userGroupsAPI.getUserGroupRates(),
    ])
    groupDefaultRates.value = Object.fromEntries(
      (groups as Group[]).map((group) => [group.id, group.rate_multiplier]),
    )
    userGroupRates.value = overrides
  } catch {
    // Metrics remain usable when the optional group-rate endpoints are unavailable.
  } finally {
    groupRatesLoaded.value = true
  }
}
type TimelineSlot = { key: string; bucket?: MonitorMatrixBucket }
function timelineSlots(buckets: MonitorMatrixBucket[]): TimelineSlot[] {
  const slots: TimelineSlot[] = []
  const byStart = new Map(buckets.map((bucket) => [new Date(bucket.bucket_start).getTime(), bucket]))
  const bucketMs = Math.max(60_000, (coverage.value?.bucket_seconds || 300) * 1000)
  const requestedStart = coverage.value?.requested_start ? new Date(coverage.value.requested_start).getTime() : NaN
  const requestedEnd = coverage.value?.requested_end ? new Date(coverage.value.requested_end).getTime() : NaN
  const end = Number.isFinite(requestedEnd) ? requestedEnd : Math.max(...byStart.keys()) + bucketMs
  const start = Number.isFinite(requestedStart) ? requestedStart : end - 18 * bucketMs
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    return Array.from({ length: 18 }, (_, index) => ({ key: `empty-${index}` }))
  }
  for (let timestamp = start; timestamp < end; timestamp += bucketMs) {
    slots.push({ key: new Date(timestamp).toISOString(), bucket: byStart.get(timestamp) })
  }
  return slots
}
function timelineSlotStart(buckets: MonitorMatrixBucket[]) {
  const key = timelineSlots(buckets)[0]?.key
  return key && !key.startsWith('empty-') ? key : coverage.value?.requested_start || ''
}
function timelineSlotEnd(buckets: MonitorMatrixBucket[]) {
  if (coverage.value?.requested_end) return coverage.value.requested_end
  const slots = timelineSlots(buckets)
  const key = slots[slots.length - 1]?.key
  return key && !key.startsWith('empty-') ? key : coverage.value?.data_through || ''
}
function timelineSlotTooltip(slot: TimelineSlot) {
  return slot.bucket ? bucketTooltip(slot.bucket) : t('channelMonitorV2.timelineMissing')
}
function platformSortKey(platform: string) {
  const index = PLATFORM_ORDER.indexOf(platform.toLowerCase())
  return index >= 0 ? index : PLATFORM_ORDER.length
}
function platformLabel(platform: string) {
  const labels: Record<string, string> = {
    anthropic: 'Claude',
    deepseek: 'DeepSeek',
    gemini: 'Gemini',
    grok: 'Grok',
    kimi: 'Kimi',
    minimax: 'MiniMax',
    openai: 'GPT',
    zhipu: '智谱',
  }
  return labels[platform.toLowerCase()] || platform
}
function formatTime(value: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat(locale.value || undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
function outcomeStatus(metrics?: MonitorMetric, health?: MonitorHealth) {
  return monitorOutcomeStatus(metrics, health, { warning_error_rate: outcomeThresholds.value.warning, critical_error_rate: outcomeThresholds.value.critical })
}
function outcomeTooltip(metrics: MonitorMetric, health: MonitorHealth) {
  if (outcomeStatus(metrics, health) === 'unknown') return t('channelMonitorV2.history.noSamples')
  const sample = metrics.request_count > 0 && metrics.request_count < health.minimum_sample
    ? 'smallSample' : metrics.request_count === 0 ? 'privateSamples' : 'observedSamples'
  return [t('channelMonitorV2.history.filteredExplanation'), t(`channelMonitorV2.history.${sample}`), t('channelMonitorV2.history.dimensionExplanation')].join(' · ')
}
function bucketTooltip(bucket: MonitorMatrixBucket) {
  return [
    formatTime(bucket.bucket_start),
    t(`channelMonitorV2.history.status.${outcomeStatus(bucket.metrics, bucket.health)}`),
    t('channelMonitorV2.history.filteredSuccessRateValue', { value: filteredSuccessRate(bucket.metrics, bucket.health) }),
    t('channelMonitorV2.history.allRequestSuccessRateValue', { value: successRate(bucket.metrics, bucket.health) }),
    t('channelMonitorV2.metrics.ttftValue', { value: formatLatencyPrivacy(bucket.metrics.ttft.p50_ms, bucket.metrics.ttft.p90_ms, bucket.metrics.ttft.avg_ms, bucket.metrics.ttft.p95_ms) }),
    outcomeTooltip(bucket.metrics, bucket.health),
  ].join(' · ')
}

onMounted(() => { void loadGroupRates() })
</script>

<style scoped>
.channel-status-cards-page{min-width:0;max-width:100%;overflow-x:clip}
.speed-probe-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-radius:10px;border:1px solid color-mix(in srgb,var(--accent) 34%,var(--border));background:var(--accent-soft,color-mix(in srgb,var(--accent) 11%,transparent));color:var(--accent);font-size:12px;font-weight:650;cursor:pointer;white-space:nowrap;transition:transform .15s ease,border-color .15s ease,background-color .15s ease}
.speed-probe-btn:hover:not(:disabled){transform:translateY(-1px);border-color:color-mix(in srgb,var(--accent) 60%,var(--border))}
.speed-probe-btn:disabled{opacity:.6;cursor:wait}
.speed-probe-strip{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 14px;margin-top:10px;border-radius:11px;border:1px solid color-mix(in srgb,var(--accent) 26%,var(--border));background:var(--surface-soft);font-size:12px}
.speed-tier-pill{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700}
.speed-tier-pill.tier-godspeed{background:rgba(22,163,74,.14);color:#15803d}
.speed-tier-pill.tier-steady{background:rgba(59,130,246,.14);color:#2563eb}
.speed-tier-pill.tier-slow{background:rgba(217,119,6,.16);color:#b45309}
.speed-metric-main{color:var(--text);font-family:var(--font-mono);font-size:12px}
.speed-metric-rounds{color:var(--muted);font-family:var(--font-mono);font-size:11px}
.speed-probe-close{border:0;background:transparent;color:var(--muted);cursor:pointer;padding:2px 6px;border-radius:6px}
.speed-probe-close:hover{color:var(--text);background:color-mix(in srgb,var(--border) 40%,transparent)}

.monitor-overview-ribbon{border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);overflow:hidden}
.ribbon-metrics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.ribbon-metric-cell{display:flex;flex-direction:column;gap:2px;padding:13px 18px;min-width:0}
.ribbon-metric-cell+.ribbon-metric-cell{border-left:1px solid var(--border)}
.ribbon-metric-label{font-size:11px;color:var(--muted)}
.ribbon-metric-value{font-family:var(--font-display);font-size:21px;font-weight:620;letter-spacing:-.03em;line-height:1.2;font-variant-numeric:tabular-nums lining-nums}
.ribbon-metric-sub{font-family:var(--font-mono);font-size:10.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ribbon-health-bar{display:flex;height:4px;width:100%;background:var(--surface-soft);overflow:hidden}
.ribbon-health-bar>span{display:block;height:100%;transition:width .35s ease}

/* 天气预报 & 甩锅雷达双栏 Pearl 卡片 */
.telemetry-intelligence-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
@media(max-width:1024px){.telemetry-intelligence-grid{grid-template-columns:1fr}}
.pearl-telemetry-panel{border:1px solid var(--border);border-radius:var(--radius-panel,15px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);padding:16px 18px;display:flex;flex-direction:column;gap:12px;min-width:0}
.telemetry-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.telemetry-panel-title{margin:0;font-family:var(--font-display);font-size:15px;font-weight:640;letter-spacing:-.02em;color:var(--text)}
.telemetry-panel-sub{margin:3px 0 0;font-size:11.5px;color:var(--muted)}
.telemetry-meta-pill,.telemetry-pool-pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;border:1px solid var(--border);background:var(--surface-soft);font-family:var(--font-mono);font-size:10px;font-weight:600;color:var(--muted);white-space:nowrap}
.telemetry-pool-pill{border-color:color-mix(in srgb,var(--accent) 32%,var(--border));color:var(--accent);background:var(--accent-soft,color-mix(in srgb,var(--accent) 10%,transparent))}
.telemetry-sub-card{border:1px solid color-mix(in srgb,var(--border) 82%,transparent);border-radius:11px;background:var(--surface-soft);padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-width:0}

.weather-cards-grid{display:grid;grid-template-columns:1fr;gap:8px}
.weather-emoji{font-size:15px;line-height:1}
.weather-badge{padding:1.5px 8px;border-radius:999px;font-size:10px;font-weight:700;white-space:nowrap}
.weather-badge.weather-sunny,.weather-badge.weather-breeze{background:rgba(22,163,74,.13);color:#15803d}
.weather-badge.weather-cloudy{background:rgba(217,119,6,.14);color:#b45309}
.weather-badge.weather-storm{background:rgba(220,38,38,.14);color:#b91c1c}
.weather-badge.weather-calm{background:color-mix(in srgb,var(--border) 42%,transparent);color:var(--muted)}
.weather-summary{margin:0;font-size:12px;line-height:1.45;color:var(--text)}
.weather-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--muted)}
.weather-advice{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.weather-rate{font-family:var(--font-mono);font-weight:700;color:var(--accent);flex-shrink:0}

.radar-rows{display:flex;flex-direction:column;gap:8px}
.radar-row-card.verdict-official_issue_routed{border-color:color-mix(in srgb,#22c55e 45%,var(--border))}
.radar-verdict-pill{padding:1.5px 8px;border-radius:999px;font-size:10px;font-weight:700;white-space:nowrap}
.radar-verdict-pill.verdict-both_healthy,.radar-verdict-pill.verdict-official_issue_routed{background:rgba(22,163,74,.14);color:#15803d}
.radar-verdict-pill.verdict-local_degraded{background:rgba(217,119,6,.15);color:#b45309}
.radar-verdict-pill.verdict-official_issue_impacted{background:rgba(220,38,38,.15);color:#b91c1c}
.radar-verdict-pill.verdict-idle{background:color-mix(in srgb,var(--border) 42%,transparent);color:var(--muted)}
.radar-dual-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.radar-track-box{display:flex;flex-direction:column;gap:2px;padding:7px 9px;border-radius:8px;border:1px solid color-mix(in srgb,var(--border) 72%,transparent);background:var(--surface);text-decoration:none;transition:border-color .15s ease}
a.radar-track-box:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--border))}
.radar-track-label{font-size:10px;color:var(--muted)}
.radar-track-val{display:inline-flex;align-items:center;gap:5px;font-family:var(--font-mono);font-size:11.5px;font-weight:650;color:var(--text)}
.radar-dot{width:6px;height:6px;border-radius:999px;background:currentColor;flex-shrink:0}
.radar-track-val.official-operational,.radar-track-val.local-healthy{color:var(--theme-success,#16a34a)}
.radar-track-val.official-degraded,.radar-track-val.local-degraded{color:var(--theme-warning,#d97706)}
.radar-track-val.official-major_outage,.radar-track-val.local-outage{color:var(--theme-danger,#dc2626)}
.radar-track-val.official-unknown,.radar-track-val.local-idle{color:var(--muted)}

.monitor-history-legend{line-height:1.6;padding:10px 14px;border:1px solid var(--border);border-radius:11px;background:var(--surface-soft)}
.platform-section-header{display:flex;align-items:center;gap:10px;padding-inline:2px}
.platform-icon-well{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;border:1px solid var(--border);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight)}
.platform-section-title{margin:0;font-family:var(--font-display);font-size:14.5px;font-weight:620;letter-spacing:-.02em;color:var(--text)}
.platform-count-pill{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 7px;border-radius:999px;border:1px solid var(--border);background:var(--surface-soft);font-family:var(--font-mono);font-size:11px;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums}
.platform-section-rule{flex:1;height:1px;background:linear-gradient(90deg,var(--border),transparent)}
.channel-status-cards-page .platform-card-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:16px}
.pearl-monitor-card{position:relative;border:1px solid var(--border);border-radius:var(--radius-panel,15px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);overflow:hidden;min-width:0;transition:border-color .2s ease,transform .2s ease,box-shadow .2s ease}
.pearl-monitor-card::before{content:'';position:absolute;inset:0 0 auto 0;height:2.5px;background:var(--border);opacity:.9}
.pearl-monitor-card[data-status='healthy']::before{background:linear-gradient(90deg,#16a34a,#22c55e 70%,transparent)}
.pearl-monitor-card[data-status='warning']::before{background:linear-gradient(90deg,#d97706,#f59e0b 70%,transparent)}
.pearl-monitor-card[data-status='critical']::before{background:linear-gradient(90deg,#dc2626,#ef4444 70%,transparent)}
.pearl-monitor-card[data-status='unknown']::before{background:linear-gradient(90deg,#9ca3af,transparent)}
.pearl-monitor-card:hover{border-color:color-mix(in srgb,var(--accent) 34%,var(--border));transform:translateY(-2px);box-shadow:inset 0 1px 0 var(--glass-highlight),0 10px 26px -14px rgba(15,23,42,.18)}
.monitor-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 18px 13px}
.pearl-monitor-card h2{font-family:var(--font-display);font-size:15.5px;font-weight:620;letter-spacing:-.02em}
.monitor-multiplier-pill{flex-shrink:0;padding:1px 6px;border-radius:6px;border:1px solid color-mix(in srgb,var(--accent) 26%,var(--border));background:var(--accent-soft,color-mix(in srgb,var(--accent) 10%,transparent));color:var(--accent);font-family:var(--font-mono);font-size:10.5px;font-weight:600}
.monitor-verify-pill{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border-radius:999px;border:1px solid transparent;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap;transition:filter .15s ease,transform .15s ease}
.monitor-verify-pill:hover{filter:brightness(1.06);transform:translateY(-1px)}
.monitor-verify-pill.is-verified{border-color:rgba(22,163,74,.32);background:rgba(22,163,74,.11);color:#15803d}
.monitor-verify-pill.is-attention{border-color:rgba(217,119,6,.36);background:rgba(217,119,6,.12);color:#b45309}

.monitor-card-status-col{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0}
.monitor-window-tag{font-family:var(--font-mono);font-size:10px;color:var(--muted);white-space:nowrap}
.status-badge-dot{width:5.5px;height:5.5px;border-radius:999px;background:currentColor}
.monitor-rate-panel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0 16px 12px;padding:11px 14px;border:1px solid color-mix(in srgb,var(--border) 84%,transparent);border-radius:11px;background:var(--surface-soft)}
.monitor-rate-cell{min-width:0}
.monitor-rate-cell-observed{padding-left:12px;border-left:1px solid color-mix(in srgb,var(--border) 84%,transparent)}
.monitor-rate-label{font-size:11px;color:var(--muted);line-height:1.35}
.pearl-monitor-card .text-2xl{font-family:var(--font-display);font-size:24px;letter-spacing:-.035em;font-variant-numeric:tabular-nums lining-nums}
.monitor-telemetry-strip{padding:11px 18px;border-top:1px solid color-mix(in srgb,var(--border) 80%,transparent)}
.monitor-timeline-box{padding:12px 18px 14px;border-top:1px solid color-mix(in srgb,var(--border) 80%,transparent);background:color-mix(in srgb,var(--surface-soft) 52%,transparent)}
.monitor-bucket-pill{padding:1px 7px;border-radius:999px;border:1px solid var(--border);background:var(--surface);font-family:var(--font-mono);font-size:10px}
.card-chart-switch{display:inline-flex;padding:1px;border-radius:7px;border:1px solid var(--border);background:var(--surface);gap:1px}
.chart-switch-btn{border:0;background:transparent;color:var(--muted);font-family:var(--font-mono);font-size:9.5px;font-weight:650;padding:1.5px 6px;border-radius:5px;cursor:pointer}
.chart-switch-btn.is-active{background:var(--accent-soft,color-mix(in srgb,var(--accent) 14%,transparent));color:var(--accent)}

.sparkline-box{position:relative;height:1.75rem;display:flex;align-items:center;justify-content:center}
.sparkline-svg{width:100%;height:100%;overflow:visible}
.sparkline-line{fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.sparkline-line.mode-ttft{stroke:#3b82f6}
.sparkline-line.mode-tps{stroke:#16a34a}
.sparkline-area.mode-ttft{fill:rgba(59,130,246,.14)}
.sparkline-area.mode-tps{fill:rgba(22,163,74,.14)}
.sparkline-peak-tag{position:absolute;right:0;top:-2px;font-family:var(--font-mono);font-size:9.5px;padding:0 4px;border-radius:4px;background:var(--surface);color:var(--muted);border:1px solid color-mix(in srgb,var(--border) 70%,transparent)}
.sparkline-empty{font-size:10.5px;color:var(--muted)}

.status-dot{display:inline-block;width:.55rem;height:.55rem;flex:none;border-radius:9999px}
.monitor-status-badge{border:1px solid transparent;border-radius:9999px}
.monitor-status-healthy{border-color:color-mix(in srgb,var(--theme-success,#16a34a) 42%,transparent);background:color-mix(in srgb,var(--theme-success,#16a34a) 14%,transparent);color:var(--theme-success,#15803d)}
.monitor-status-warning{border-color:color-mix(in srgb,var(--theme-warning,#d97706) 46%,transparent);background:color-mix(in srgb,var(--theme-warning,#d97706) 15%,transparent);color:var(--theme-warning,#b45309)}
.monitor-status-critical{border-color:color-mix(in srgb,var(--theme-danger,#dc2626) 48%,transparent);background:color-mix(in srgb,var(--theme-danger,#dc2626) 15%,transparent);color:var(--theme-danger,#b91c1c)}
.monitor-status-unknown{border-color:var(--theme-border,#e5e7eb);background:var(--theme-surface-soft,#f9fafb);color:var(--theme-text-muted,#6b7280)}
.monitor-value-healthy{color:var(--theme-success,#16a34a)}
.monitor-value-warning{color:var(--theme-warning,#d97706)}
.monitor-value-critical{color:var(--theme-danger,#dc2626)}
.monitor-value-unknown{color:var(--theme-text-muted,#6b7280)}
.health-healthy{background:#22c55e}.health-warning{background:#f59e0b}.health-critical{background:#ef4444}.health-unknown{background:#9ca3af}
.metric-label{color:var(--muted);font-size:10.5px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.metric-value{margin-top:.15rem;color:var(--text);font-family:var(--font-mono);font-size:12.5px;font-weight:600;line-height:1.25rem;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.timeline-grid{display:grid;grid-template-columns:repeat(var(--timeline-count,18),minmax(0,1fr));gap:.2rem;height:1.75rem}
.timeline-cell{display:flex;align-items:flex-end;min-width:0;height:1.75rem;border-radius:4px;background:color-mix(in srgb,var(--border) 32%,transparent);outline-offset:2px;transition:transform .14s ease,filter .14s ease}
.timeline-cell:hover{transform:scaleY(1.08);filter:brightness(1.08)}
.timeline-bar{display:block;width:100%;border-radius:inherit;transform-origin:center bottom;pointer-events:none}
.timeline-bar:not(.health-unknown){animation:timeline-rise 800ms ease-in-out both;animation-delay:calc(var(--timeline-index) * 22ms + var(--timeline-phase,0ms))}
.monitor-card:nth-child(3n+2){--timeline-phase:70ms}
.monitor-card:nth-child(3n){--timeline-phase:140ms}
.timeline-bar.health-unknown{background:#9ca3af;opacity:.55}

/* 真身验钞机弹窗 */
.verify-modal-backdrop{position:fixed;inset:0;z-index:110;display:grid;place-items:center;padding:18px;background:rgba(2,6,23,.65);backdrop-filter:blur(8px)}
.verify-modal-card{width:min(100%,520px);border-radius:16px;border:1px solid var(--border);background:var(--surface);color:var(--text);box-shadow:0 24px 60px -22px rgba(0,0,0,.55);overflow:hidden}
.verify-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 18px 12px;border-bottom:1px solid var(--border)}
.verify-modal-eyebrow{margin:0;font-family:var(--font-mono);font-size:10px;font-weight:700;letter-spacing:.1em;color:var(--accent)}
.verify-modal-title{margin:3px 0 0;font-family:var(--font-display);font-size:16px;font-weight:700}
.verify-modal-sub{margin:2px 0 0;font-size:11.5px;color:var(--muted)}
.verify-modal-close{width:28px;height:28px;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--muted);cursor:pointer}
.verify-modal-body{padding:16px 18px 18px;display:flex;flex-direction:column;gap:14px}
.verify-verdict-banner{padding:10px 12px;border-radius:11px;display:flex;flex-direction:column;gap:3px;font-size:12px}
.verify-verdict-banner.is-verified{border:1px solid rgba(22,163,74,.32);background:rgba(22,163,74,.1);color:#15803d}
.verify-verdict-banner.is-warn{border:1px solid rgba(217,119,6,.36);background:rgba(217,119,6,.12);color:#b45309}
.verify-metrics-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.verify-metric-box{padding:11px 12px;border-radius:11px;border:1px solid var(--border);background:var(--surface-soft);display:flex;flex-direction:column;gap:3px}
.verify-metric-box>span{font-size:11px;color:var(--muted)}
.verify-metric-box>strong{font-family:var(--font-mono);font-size:18px;font-weight:700;color:var(--text)}
.verify-metric-box>small{font-size:10.5px;color:var(--muted)}
.verify-modal-footnote{margin:0;font-size:11px;line-height:1.5;color:var(--muted)}

@keyframes timeline-rise{0%{transform:scaleY(.3)}40%{transform:scaleY(1)}65%{transform:scaleY(.65)}100%{transform:scaleY(1)}}
@media(max-width:760px){
  .ribbon-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ribbon-metric-cell:nth-child(3){border-left:0}
  .ribbon-metric-cell:nth-child(n+3){border-top:1px solid var(--border)}
  .verify-metrics-grid{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){.timeline-bar:not(.health-unknown){animation:none}.pearl-monitor-card:hover{transform:none}}
</style>
