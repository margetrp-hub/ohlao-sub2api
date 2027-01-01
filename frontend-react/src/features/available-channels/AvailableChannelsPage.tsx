/**
 * /available-channels — 1:1 visual & interactive port of Vue
 * frontend/src/views/user/AvailableChannelsView.vue + PearlAvailableChannels.vue.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Check,
  Clock,
  Globe,
  KeyRound,
  RefreshCw,
  Search,
  Shield,
  X,
} from 'lucide-react'
import { UiSegmentedControl, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlGroupBadge } from '@/components/PearlGroupBadge'
import { PlatformIcon } from '@/components/PlatformIcon'
import { ModelHubTabs } from '@/components/WorkspaceHubTabs'
import { channelsDomain } from '@/api/domains/channels'
import type { UserAvailableChannel, UserAvailableGroup } from '@/api/contracts/channels'
import { useAppStore } from '@/stores/app'
import { platformMeta } from '@/lib/platforms'
import { formatPeakRateWindow, hasPeakRate, serverTimezoneLabel } from '@/lib/peakRate'
import { formatGroupRateDelta, formatGroupRateValue } from '@/lib/groupRateSignals'

const MODEL_COLLAPSE_LIMIT = 6

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}

export function AvailableChannelsPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const serverUtcOffset = useAppStore((s) => s.serverUtcOffset)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedPlatform, setSelectedPlatform] = useState('')
  const [compareMode, setCompareMode] = useState(false)
  const [expandedCards, setExpandedCards] = useState<Set<string>>(() => new Set())
  const [copiedModel, setCopiedModel] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (event.key !== '/' || isEditableElement(event.target)) return
      const input = searchInputRef.current
      if (!input || input.disabled) return
      event.preventDefault()
      input.focus()
      input.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const copyModelName = useCallback(
    async (name: string) => {
      if (!name) return
      try {
        await navigator.clipboard.writeText(name)
        setCopiedModel(name)
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedModel((cur) => (cur === name ? null : cur))
          copyTimerRef.current = null
        }, 1500)
        toast.notify({
          tone: 'success',
          title: isZh ? `已复制模型名：${name}` : `Copied model: ${name}`,
        })
      } catch {
        toast.notify({
          tone: 'danger',
          title: isZh ? '复制失败，请手动复制' : 'Copy failed — please copy manually',
        })
      }
    },
    [isZh, toast],
  )

  const channelsQuery = useQuery({
    queryKey: ['user', 'available-channels'],
    queryFn: ({ signal }) => channelsDomain.getAvailable(signal),
    retry: false,
  })

  const ratesQuery = useQuery({
    queryKey: ['user', 'group-rates'],
    queryFn: ({ signal }) => channelsDomain.getUserGroupRates(signal),
    retry: false,
  })

  const channels = useMemo<UserAvailableChannel[]>(() => {
    const raw = Array.isArray(channelsQuery.data) ? channelsQuery.data : []
    return raw.map((ch) => ({
      ...ch,
      platforms: Array.isArray(ch.platforms)
        ? ch.platforms.map((p) => ({
            ...p,
            groups: Array.isArray(p.groups) ? p.groups : [],
            supported_models: Array.isArray(p.supported_models) ? p.supported_models : [],
          }))
        : [],
    }))
  }, [channelsQuery.data])
  const userGroupRates = ratesQuery.data ?? {}

  const stats = useMemo(() => {
    const platformSet = new Set<string>()
    const groupSet = new Set<number>()
    const modelSet = new Set<string>()
    for (const ch of channels) {
      for (const p of ch.platforms) {
        platformSet.add(p.platform)
        for (const g of p.groups) groupSet.add(g.id)
        for (const m of p.supported_models) modelSet.add(m.name)
      }
    }
    return {
      channels: channels.length,
      platforms: platformSet.size,
      groups: groupSet.size,
      models: modelSet.size,
    }
  }, [channels])

  const filteredChannels = useMemo<UserAvailableChannel[]>(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return channels
    return channels
      .map((ch) => {
        if (
          ch.name.toLowerCase().includes(q) ||
          (ch.description || '').toLowerCase().includes(q)
        ) {
          return ch
        }
        const matchingSections = ch.platforms.filter(
          (p) =>
            p.platform.toLowerCase().includes(q) ||
            p.groups.some((g) => g.name.toLowerCase().includes(q)) ||
            p.supported_models.some((m) => m.name.toLowerCase().includes(q)),
        )
        return matchingSections.length ? { ...ch, platforms: matchingSections } : null
      })
      .filter((ch): ch is UserAvailableChannel => ch !== null)
  }, [channels, searchQuery])

  const platforms = useMemo(
    () => [
      ...new Set(filteredChannels.flatMap((row) => row.platforms.map((s) => s.platform))),
    ],
    [filteredChannels],
  )

  const activePlatform =
    selectedPlatform && platforms.includes(selectedPlatform) ? selectedPlatform : ''

  const selectedRows = useMemo(
    () =>
      filteredChannels
        .map((row) => ({
          ...row,
          platforms: row.platforms.filter(
            (section) => !activePlatform || section.platform === activePlatform,
          ),
        }))
        .filter((row) => row.platforms.length > 0),
    [filteredChannels, activePlatform],
  )

  const sections = useMemo(
    () =>
      selectedRows.flatMap((row) =>
        row.platforms.map((section) => ({
          name: row.name,
          description: row.description,
          section,
        })),
      ),
    [selectedRows],
  )

  const tzLabel = serverTimezoneLabel(serverUtcOffset)

  const toggleExpand = (key: string) => {
    setExpandedCards((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const renderGroupList = (groups: UserAvailableGroup[]) => (
    <div className="workspace-channel-groups">
      {groups.length === 0 ? (
        <span>-</span>
      ) : (
        groups.map((group) => {
          const peakText = hasPeakRate(group) ? formatPeakRateWindow(group, tzLabel) : ''
          return (
            <div key={group.id}>
              {group.is_exclusive ? (
                <Shield size={12} aria-label={t('availableChannels.exclusiveTooltip')} />
              ) : (
                <Globe size={12} aria-label={t('availableChannels.publicTooltip')} />
              )}
              <PlaneLink
                to={`/model-plaza?platform=${encodeURIComponent(group.platform)}&q=${encodeURIComponent(group.name)}`}
                className="channel-group-link"
                title={
                  isZh
                    ? `在模型广场查看「${group.name}」`
                    : `Inspect ${group.name} in Model Plaza`
                }
              >
                <PearlGroupBadge
                  name={group.name}
                  platform={group.platform}
                  subscriptionType={group.subscription_type}
                  rateMultiplier={group.rate_multiplier}
                  userRateMultiplier={userGroupRates[group.id] ?? null}
                  alwaysShowRate
                />
              </PlaneLink>
              {group.is_new ? (
                <span
                  className="workspace-group-signal workspace-group-signal--new"
                  title={t('common.newGroupTooltip')}
                >
                  {t('common.newGroupBadge')}
                </span>
              ) : null}
              {group.recent_rate_change ? (
                <span
                  className={`workspace-group-signal ${
                    group.recent_rate_change.direction === 'down'
                      ? 'workspace-group-signal--down'
                      : 'workspace-group-signal--up'
                  }`}
                  title={t('common.rateChangeTooltip', {
                    prev: formatGroupRateValue(group.recent_rate_change.previous_rate),
                  })}
                >
                  {formatGroupRateDelta(group.recent_rate_change)}
                </span>
              ) : null}
              {group.is_self_operated ? (
                <span className="workspace-self-operated">
                  {group.self_operated_funding_mode === 'bonus_only'
                    ? t('availableChannels.selfOperatedBonus')
                    : t('availableChannels.selfOperatedBalance')}
                </span>
              ) : null}
              {peakText ? (
                <span
                  className="workspace-peak-rate"
                  title={`${t('common.peakRateTooltip', { window: peakText })}${t('common.peakRateImageNote')}`}
                >
                  <Clock size={11} />
                  {peakText}
                </span>
              ) : null}
            </div>
          )
        })
      )}
    </div>
  )

  const isLoading = channelsQuery.isPending
  const isRefreshing = channelsQuery.isFetching || ratesQuery.isFetching
  const loadError = channelsQuery.isError
  const ratesError = ratesQuery.isError

  const refetchAll = () => {
    void channelsQuery.refetch()
    void ratesQuery.refetch()
  }

  const actions = (
    <>
      <PlaneLink to="/keys" className="btn btn-primary">
        <KeyRound size={14} aria-hidden="true" />
        {isZh ? '去创建 Key' : 'Create Key'}
      </PlaneLink>
      <button
        type="button"
        className="btn btn-secondary btn-icon"
        disabled={isRefreshing}
        aria-label={t('common.refresh')}
        title={t('common.refresh')}
        onClick={refetchAll}
      >
        <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : undefined} aria-hidden="true" />
      </button>
    </>
  )

  return (
    <PearlWorkspaceShell>
      <PearlAccountPage title={t('nav.availableChannels')} actions={actions}>
        <ModelHubTabs />
        <section className="pearl-kpi-strip" aria-label={isZh ? '可用渠道概览' : 'Channel summary'}>
          <div className="pearl-kpi-card is-accent">
            <span>{isZh ? '可用渠道' : 'Channels'}</span>
            <strong>{stats.channels}</strong>
          </div>
          <div className="pearl-kpi-card">
            <span>{isZh ? '覆盖平台' : 'Platforms'}</span>
            <strong>{stats.platforms}</strong>
          </div>
          <div className="pearl-kpi-card">
            <span>{isZh ? '关联分组' : 'Groups'}</span>
            <strong>{stats.groups}</strong>
          </div>
          <div className="pearl-kpi-card is-success">
            <span>{isZh ? '支持模型' : 'Models'}</span>
            <strong>{stats.models}</strong>
          </div>
        </section>

        <div className="pearl-available" aria-busy={isRefreshing}>
          <div className="pearl-account-surface channel-view-toolbar">
            <div className="channel-search-wrap">
              <Search size={14} className="channel-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                placeholder={t('availableChannels.searchPlaceholder')}
                aria-label={t('availableChannels.searchPlaceholder')}
                className="input"
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  className="channel-search-clear"
                  aria-label={isZh ? '清除搜索' : 'Clear search'}
                  onClick={() => {
                    setSearchQuery('')
                    searchInputRef.current?.focus()
                  }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="platform-tabs" role="group" aria-label={t('availableChannels.columns.platform')}>
              <button
                type="button"
                aria-pressed={activePlatform === ''}
                onClick={() => setSelectedPlatform('')}
              >
                {t('workspace.allChannels')}
              </button>
              {platforms.map((platform) => (
                <button
                  key={platform}
                  type="button"
                  aria-pressed={activePlatform === platform}
                  onClick={() => setSelectedPlatform(platform)}
                >
                  <PlatformIcon platform={platform} size="sm" />
                  {platformMeta(platform).label}
                </button>
              ))}
            </div>

            <div className="channel-toolbar-right">
              <span className="channel-count-text">
                {isZh
                  ? `${selectedRows.length} / ${channels.length} 个渠道`
                  : `${selectedRows.length} / ${channels.length}`}
              </span>
              <UiSegmentedControl
                size="sm"
                value={compareMode ? 'table' : 'cards'}
                label={isZh ? '切换展示方式' : 'Switch view mode'}
                options={[
                  { value: 'cards', label: isZh ? '卡片' : 'Cards' },
                  { value: 'table', label: isZh ? '表格' : 'Table' },
                ]}
                onValueChange={(val) => setCompareMode(val === 'table')}
              />
            </div>
          </div>

          {ratesError && !loadError ? (
            <div className="pearl-account-error-state" role="alert">
              <span>
                {isZh
                  ? '专属分组倍率加载失败，当前仅显示默认倍率。'
                  : 'Failed to load custom group rates; showing default multipliers.'}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isRefreshing}
                onClick={() => void ratesQuery.refetch()}
              >
                {t('workspace.retry')}
              </button>
            </div>
          ) : null}

          {isLoading && channels.length === 0 ? (
            <div className="channel-grid" role="status" aria-label={t('common.loading')}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="pearl-account-surface channel-card">
                  <div className="pearl-loading-block" style={{ height: 22, width: '50%' }} />
                  <div className="pearl-loading-block" style={{ height: 14, width: '80%' }} />
                  <div className="pearl-loading-block" style={{ height: 28, width: '70%' }} />
                </div>
              ))}
            </div>
          ) : loadError || selectedRows.length === 0 ? (
            <div className="channel-state">
              <p role={loadError ? 'alert' : undefined}>
                {t(
                  loadError
                    ? 'workspace.loadFailed'
                    : searchQuery.trim()
                      ? 'workspace.noResults'
                      : 'availableChannels.empty',
                )}
              </p>
              {loadError || searchQuery.trim() ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isRefreshing}
                  onClick={() => {
                    if (loadError) refetchAll()
                    else setSearchQuery('')
                  }}
                >
                  {t(loadError ? 'workspace.retry' : 'common.reset')}
                </button>
              ) : null}
            </div>
          ) : compareMode ? (
            <div className="pearl-account-surface channel-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('availableChannels.columns.name')}</th>
                    <th>{t('availableChannels.columns.description')}</th>
                    <th>{t('availableChannels.columns.platform')}</th>
                    <th>{t('availableChannels.columns.groups')}</th>
                    <th>{t('availableChannels.columns.supportedModels')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((item, idx) => {
                    const rowKey = `tbl-${item.name}-${item.section.platform}-${idx}`
                    const models = item.section.supported_models
                    const expanded = expandedCards.has(rowKey)
                    const visible =
                      expanded || models.length <= MODEL_COLLAPSE_LIMIT
                        ? models
                        : models.slice(0, MODEL_COLLAPSE_LIMIT)
                    return (
                      <tr key={rowKey}>
                        <td style={{ fontWeight: 600 }}>{item.name}</td>
                        <td style={{ color: 'var(--muted)' }}>{item.description || '—'}</td>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <PlatformIcon platform={item.section.platform} size="sm" />
                            {platformMeta(item.section.platform).label}
                          </span>
                        </td>
                        <td>{renderGroupList(item.section.groups)}</td>
                        <td>
                          <div className="channel-table-models">
                            {models.length ? (
                              <>
                                {visible.map((m) => (
                                  <button
                                    key={m.name}
                                    type="button"
                                    className={`channel-model-chip${copiedModel === m.name ? ' is-copied' : ''}`}
                                    title={isZh ? `点击复制 ${m.name}` : `Copy ${m.name}`}
                                    onClick={() => void copyModelName(m.name)}
                                  >
                                    {copiedModel === m.name ? (
                                      <Check size={11} className="pearl-pop-check" aria-hidden="true" />
                                    ) : null}
                                    <span>{m.name}</span>
                                  </button>
                                ))}
                                {models.length > MODEL_COLLAPSE_LIMIT ? (
                                  <button
                                    type="button"
                                    className="channel-models-toggle"
                                    aria-expanded={expanded}
                                    onClick={() => toggleExpand(rowKey)}
                                  >
                                    {expanded
                                      ? isZh
                                        ? '收起'
                                        : 'Less'
                                      : `+${models.length - MODEL_COLLAPSE_LIMIT} ${isZh ? '更多' : 'more'}`}
                                  </button>
                                ) : null}
                              </>
                            ) : (
                              <span style={{ color: 'var(--muted)' }}>
                                {t('availableChannels.noModels')}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="channel-grid">
              {sections.map((item, idx) => {
                const key = `${item.name}-${item.section.platform}-${idx}`
                const models = item.section.supported_models
                const expanded = expandedCards.has(key)
                const visible =
                  expanded || models.length <= MODEL_COLLAPSE_LIMIT
                    ? models
                    : models.slice(0, MODEL_COLLAPSE_LIMIT)
                const meta = platformMeta(item.section.platform)
                return (
                  <article key={key} className="pearl-account-surface channel-card">
                    <header>
                      <span className="channel-platform" style={{ color: meta.color }}>
                        <PlatformIcon platform={item.section.platform} size="lg" />
                      </span>
                      <div>
                        <h2>{item.name}</h2>
                        <span>{meta.label}</span>
                      </div>
                      <small>
                        {models.length} {t('dashboard.model')}
                      </small>
                    </header>
                    {item.description ? (
                      <p className="channel-description">{item.description}</p>
                    ) : null}
                    {renderGroupList(item.section.groups)}
                    <div className="channel-models">
                      {visible.map((model) => (
                        <button
                          key={model.name}
                          type="button"
                          className={`channel-model-chip${copiedModel === model.name ? ' is-copied' : ''}`}
                          title={isZh ? `点击复制 ${model.name}` : `Copy ${model.name}`}
                          onClick={() => void copyModelName(model.name)}
                        >
                          {copiedModel === model.name ? (
                            <Check size={12} className="pearl-pop-check" aria-hidden="true" />
                          ) : (
                            <PlatformIcon
                              platform={model.platform || item.section.platform}
                              size="xs"
                            />
                          )}
                          <span>{model.name}</span>
                        </button>
                      ))}
                      {models.length > MODEL_COLLAPSE_LIMIT ? (
                        <button
                          type="button"
                          className="channel-models-toggle"
                          aria-expanded={expanded}
                          onClick={() => toggleExpand(key)}
                        >
                          {expanded
                            ? isZh
                              ? '收起'
                              : 'Less'
                            : `+${models.length - MODEL_COLLAPSE_LIMIT} ${isZh ? '更多' : 'more'}`}
                        </button>
                      ) : null}
                      {models.length === 0 ? <span>{t('availableChannels.noModels')}</span> : null}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </PearlAccountPage>
    </PearlWorkspaceShell>
  )
}
