/**
 * /model-plaza (alias /catalog) — 1:1 visual & interactive port of Vue
 * ModelPlazaView.vue + PearlModelPlaza.vue + ModelPlazaContent.vue + PlazaFilterBar.vue.
 * - Authenticated on /model-plaza -> PearlWorkspaceShell (with docked header search/back/compare actions)
 * - Guest or /catalog -> PublicSiteLayout (.oh-public-models editorial presentation)
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Layers3,
  LayoutGrid,
  List,
  RotateCw,
  Search,
  X,
} from 'lucide-react'
import { UiDrawer, UiTabs, useToast } from '@ai-design-system/react/primitives'
import { catalogDomain } from '@/api/domains/catalog'
import { PublicSiteLayout } from '@/app/PublicSiteLayout'
import { PearlWorkspaceShell, useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'
import { PlatformIcon } from '@/components/PlatformIcon'
import { ModelHubTabs } from '@/components/WorkspaceHubTabs'
import { PearlHint } from '@/components/PearlHint'
import { PearlSelect } from '@/components/PearlSelect'
import { Markdown } from '@/components/Markdown'
import { platformAccentColor, platformMeta } from '@/lib/platforms'
import {
  aggregateModelCards,
  groupRate,
  modelPlatformGroups,
  modelRate,
  previewModels,
  type ModelCard,
  type ModelOffer,
} from './modelCards'
import { PlazaModelComparisonTable } from './PlazaModelComparisonTable'
import { PlazaModelCard } from './PlazaModelCard'
import { PearlModelComparison, type ModelComparisonEntry } from './PearlModelComparison'

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}

function PlazaWorkspaceBody({ embedded }: { embedded: boolean }) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [searchParams, setSearchParams] = useSearchParams()
  const rootRef = useRef<HTMLElement | null>(null)

  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [selectedKey, setSelectedKey] = useState<string | null>(searchParams.get('platform'))

  // Drill-down filters inside a selected platform
  const [filterGroupId, setFilterGroupId] = useState<number | 'all'>('all')
  const [filterRate, setFilterRate] = useState<number | 'all'>('all')
  const [filterSearch, setFilterSearch] = useState('')
  const [viewMode, setViewMode] = useState<'list' | 'card'>('list')
  const [expandAllGroups, setExpandAllGroups] = useState(false)
  const [visibleCount, setVisibleCount] = useState(24)

  const [comparisonSelections, setComparisonSelections] = useState<
    Array<Omit<ModelComparisonEntry, 'offer'>>
  >([])
  const [detailsName, setDetailsName] = useState('')
  const [detailsKeys, setDetailsKeys] = useState<string[]>([])
  const [detailsOpen, setDetailsOpen] = useState(false)

  const query = useQuery({
    queryKey: ['model-plaza', isAuthenticated],
    queryFn: ({ signal }) => catalogDomain.getModelPlaza({ signal }),
    staleTime: 60_000,
    retry: false,
  })

  const response = query.data ?? null
  const allPlatforms = useMemo(() => modelPlatformGroups(response), [response])
  const platforms = useMemo(() => modelPlatformGroups(response, search), [response, search])
  const selected = useMemo(
    () => allPlatforms.find((p) => p.key === selectedKey) ?? null,
    [allPlatforms, selectedKey],
  )

  const allModelCards = useMemo(
    () => aggregateModelCards(response?.groups ?? []),
    [response],
  )
  const currentOffers = useMemo(
    () => new Map(allModelCards.flatMap((c) => c.offers.map((o) => [o.key, o] as const))),
    [allModelCards],
  )

  const quickMatches = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    return allModelCards.filter(
      (card) =>
        card.name.toLowerCase().includes(q) ||
        card.offers.some((offer) => offer.group.name.toLowerCase().includes(q)),
    )
  }, [allModelCards, search])

  const comparisonEntries = useMemo<ModelComparisonEntry[]>(
    () =>
      comparisonSelections.map((entry) => {
        const offer = currentOffers.get(entry.key)
        return { ...entry, groupName: offer?.group.name ?? entry.groupName, offer }
      }),
    [comparisonSelections, currentOffers],
  )

  const comparisonKeys = useMemo(
    () => comparisonSelections.map((e) => e.key),
    [comparisonSelections],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (event.key !== '/' || isEditableElement(event.target)) return
      const input = (rootRef.current || document).querySelector<HTMLInputElement>(
        'input[data-search-input], input[type="search"]',
      )
      if (!input || input.disabled) return
      event.preventDefault()
      input.focus()
      input.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openPlatform = (key: string) => {
    setSelectedKey(key)
    setFilterGroupId('all')
    setFilterRate('all')
    setFilterSearch('')
    setVisibleCount(24)
    const next = new URLSearchParams(searchParams)
    next.set('platform', key)
    setSearchParams(next, { replace: true })
  }

  const backToPlatforms = () => {
    setSelectedKey(null)
    const next = new URLSearchParams(searchParams)
    next.delete('platform')
    setSearchParams(next, { replace: true })
  }

  const addComparison = (card: ModelCard) => {
    setComparisonSelections((prev) => {
      const keys = new Set(prev.map((e) => e.key))
      const added = [...prev]
      for (const offer of card.offers) {
        if (keys.has(offer.key)) continue
        keys.add(offer.key)
        added.push({
          key: offer.key,
          name: offer.model.name,
          groupName: offer.group.name,
          platform: platformMeta(offer.model.platform || offer.group.platform).key,
        })
      }
      return added
    })
  }

  const removeComparison = (key: string) => {
    setComparisonSelections((prev) => prev.filter((e) => e.key !== key))
  }

  const clearComparison = () => {
    const previous = [...comparisonSelections]
    setComparisonSelections([])
    if (previous.length > 0) {
      toast.notify({
        title: isZh ? `已清空 ${previous.length} 项比价模型` : `Cleared ${previous.length} compared offers`,
        action: {
          label: isZh ? '撤销' : 'Undo',
          onClick: () => setComparisonSelections(previous),
        },
      })
    }
  }

  const openDetails = (card: ModelCard) => {
    setDetailsName(card.name)
    setDetailsKeys(card.offers.map((o) => o.key))
    setDetailsOpen(true)
  }

  const connectOffer = (offer: ModelOffer) => {
    if (query.isFetching || query.isError || !currentOffers.has(offer.key)) return
    const qs = new URLSearchParams({ model: offer.model.name, group: String(offer.group.id) }).toString()
    const target = `/keys/connect?${qs}`
    if (isAuthenticated) {
      window.location.assign(target)
    } else {
      window.location.assign(`/login?redirect=${encodeURIComponent(target)}`)
    }
  }

  const focusComparison = () => {
    const el = rootRef.current?.querySelector<HTMLElement>('#pearl-model-comparison')
    el?.focus({ preventScroll: true })
    el?.scrollIntoView?.({ behavior: 'auto', block: 'nearest' })
  }

  // Selected platform sub-filtering (1:1 ModelPlazaContent + PlazaFilterBar)
  const selectedGroups = useMemo(() => selected?.groups ?? [], [selected])
  const groupOptions = useMemo(
    () =>
      selectedGroups.map((g) => ({
        id: g.id,
        name: g.name,
        platform: g.platform,
        rate: groupRate(g),
        rates: [...new Set(g.models.map((m) => modelRate(g, m)))],
      })),
    [selectedGroups],
  )
  const rates = useMemo(
    () =>
      [...new Set(selectedGroups.flatMap((g) => g.models.map((m) => modelRate(g, m))))].sort(
        (a, b) => a - b,
      ),
    [selectedGroups],
  )

  const filteredSelectedGroups = useMemo(() => {
    let groups = selectedGroups
    if (filterGroupId !== 'all') groups = groups.filter((g) => g.id === filterGroupId)
    const q = filterSearch.trim().toLowerCase()
    groups = groups
      .map((g) => ({
        ...g,
        models: g.models.filter(
          (m) =>
            (filterRate === 'all' || modelRate(g, m) === filterRate) &&
            (!q || m.name.toLowerCase().includes(q)),
        ),
      }))
      .filter((g) => g.models.length > 0)
    return [...groups].sort((a, b) => groupRate(a) - groupRate(b) || a.name.localeCompare(b.name))
  }, [selectedGroups, filterGroupId, filterRate, filterSearch])

  const selectedModelCards = useMemo(
    () => aggregateModelCards(filteredSelectedGroups),
    [filteredSelectedGroups],
  )
  const hasMultiGroupCards = useMemo(
    () => selectedModelCards.some((c) => c.offers.length > 1),
    [selectedModelCards],
  )

  const detailsCard = useMemo<ModelCard | undefined>(() => {
    const offers = detailsKeys.flatMap((k) => (currentOffers.has(k) ? [currentOffers.get(k)!] : []))
    return offers.length
      ? {
          name: detailsName,
          platforms: [...new Set(offers.map((o) => o.model.platform || o.group.platform))],
          offers,
        }
      : undefined
  }, [currentOffers, detailsKeys, detailsName])

  const detailStepperCards = useMemo(
    () => (selected ? selectedModelCards : quickMatches.length > 0 ? quickMatches : allModelCards),
    [allModelCards, quickMatches, selected, selectedModelCards],
  )
  const detailsIndex = useMemo(
    () => (detailsOpen && detailsName ? detailStepperCards.findIndex((c) => c.name === detailsName) : -1),
    [detailStepperCards, detailsName, detailsOpen],
  )
  const stepDetailsCard = (nextIdx: number) => {
    const card = detailStepperCards[nextIdx]
    if (!card) return
    setDetailsName(card.name)
    setDetailsKeys(card.offers.map((o) => o.key))
  }

  const headingActions = (
    <div className="plaza-heading-actions">
      {comparisonEntries.length > 0 ? (
        <button type="button" className="back-button comparison-jump" onClick={focusComparison}>
          <Layers3 size={14} />
          {isZh ? `比价 ${comparisonEntries.length}` : `Compare (${comparisonEntries.length})`}
        </button>
      ) : null}
      {selected ? (
        <button type="button" className="back-button" onClick={backToPlatforms}>
          <ArrowLeft size={15} />
          {isZh ? '全部平台' : 'All platforms'}
        </button>
      ) : (
        <label className="platform-search">
          <Search size={15} />
          <input
            value={search}
            data-search-input
            type="search"
            placeholder={isZh ? '搜索平台、模型或分组 (/)' : 'Search platforms, models, or groups (/)'}
            aria-label={isZh ? '搜索平台、模型或分组' : 'Search platforms, models, or groups'}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
    </div>
  )

  useWorkspaceHeader(
    embedded ? (selected ? selected.label : t('modelPlaza.title')) : '',
    embedded ? headingActions : null,
  )

  const filtersActive =
    filterGroupId !== 'all' || filterRate !== 'all' || filterSearch.trim() !== ''

  return (
    <section ref={rootRef} className="pearl-model-plaza" aria-busy={query.isFetching}>
      {embedded ? <ModelHubTabs /> : null}
      {!embedded ? (
        <header className="plaza-heading">
          <div className="plaza-heading-main">
            <p className="eyebrow">MODEL LIBRARY</p>
            <div className="plaza-title-row">
              <h1 className="plaza-heading-title">
                {selected ? selected.label : t('modelPlaza.title')}
                <PearlHint
                  align="left"
                  title={isZh ? '计费倍率' : 'Billing Multiplier'}
                  text={
                    isZh
                      ? '基准价 × 分组倍率 × 个人或会员折扣。缓存命中享折扣。'
                      : 'Base price × group multiplier × personal or membership discount. Cache hits apply reduced rates.'
                  }
                  label={isZh ? '查看计费倍率公式' : 'View billing multiplier formula'}
                />
              </h1>
              {selected ? (
                <span className="plaza-count-pill">
                  {isZh
                    ? `${selected.modelCount} 个模型 · ${selected.groups.length} 个分组`
                    : `${selected.modelCount} models · ${selected.groups.length} groups`}
                </span>
              ) : null}
            </div>
          </div>
          {response?.description?.trim() ? (
            <div className="plaza-inline-notice">
              <Markdown source={response.description} />
            </div>
          ) : null}
          {headingActions}
        </header>
      ) : null}

      {response && (query.isFetching || query.isError) ? (
        <div className="plaza-update-state" role={query.isError ? 'alert' : 'status'}>
          <span>{t(query.isError ? 'modelPlaza.loadFailed' : 'common.refreshing')}</span>
          {query.isError ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {t('common.tryAgain')}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={`plaza-workspace${comparisonEntries.length ? ' with-comparison' : ''}`}>
        <div className="plaza-library">
          {query.isPending && !response ? (
            <div className="platform-grid" role="status">
              {[0, 1, 2, 3, 4, 5].map((item) => (
                <div key={item} className="platform-skeleton" aria-hidden="true" />
              ))}
              <span className="sr-only">{t('common.loading')}</span>
            </div>
          ) : query.isError && !response ? (
            <div className="plaza-state" role="alert">
              <p>{t('modelPlaza.loadFailed')}</p>
              <button type="button" className="btn btn-secondary" onClick={() => void query.refetch()}>
                <RotateCw size={14} />
                {t('common.tryAgain')}
              </button>
            </div>
          ) : selected ? (
            <>
              <div className="plaza-platform-strip">
                <UiTabs
                  variant="segment"
                  size="sm"
                  hidePanels
                  label={isZh ? '快速切换平台' : 'Switch platform'}
                  value={selectedKey ?? ''}
                  items={allPlatforms.map((platform) => ({
                    value: platform.key,
                    label: platform.label,
                    badge: platform.modelCount,
                  }))}
                  onValueChange={(val) => openPlatform(val)}
                />
                {!isAuthenticated ? (
                  <p className="plaza-strip-hint">{t('modelPlaza.anonymousHint')}</p>
                ) : null}
              </div>

              <div className="plaza-content">
                {/* Faceted Filter Bar */}
                <div className="plaza-filter-card">
                  <div className="plaza-mobile-filters">
                    <label>
                      <span>{t('modelPlaza.filters.rateLabel')}</span>
                      <PearlSelect
                        size="sm"
                        className="plaza-mobile-select"
                        value={String(filterRate)}
                        ariaLabel={t('modelPlaza.filters.rateLabel')}
                        options={[
                          { value: 'all', label: t('modelPlaza.filters.all') },
                          ...rates.map((r) => ({ value: String(r), label: `${r}x` })),
                        ]}
                        onChange={(val) =>
                          setFilterRate(val === 'all' ? 'all' : Number(val))
                        }
                      />
                    </label>
                    <label className="plaza-mobile-group">
                      <span>{t('modelPlaza.filters.groupLabel')}</span>
                      <PearlSelect
                        size="sm"
                        className="plaza-mobile-select"
                        value={String(filterGroupId)}
                        ariaLabel={t('modelPlaza.filters.groupLabel')}
                        options={[
                          { value: 'all', label: t('modelPlaza.filters.all') },
                          ...groupOptions.map((g) => ({ value: String(g.id), label: g.name })),
                        ]}
                        onChange={(val) =>
                          setFilterGroupId(val === 'all' ? 'all' : Number(val))
                        }
                      />
                    </label>
                  </div>

                  <div className="plaza-desktop-filter plaza-filter-row">
                    <span className="plaza-filter-label">{t('modelPlaza.filters.groupLabel')}</span>
                    <div className="plaza-filter-chips">
                      <button
                        type="button"
                        className={`plaza-chip ${filterGroupId === 'all' ? 'chip-active' : 'chip-neutral'}`}
                        aria-pressed={filterGroupId === 'all'}
                        onClick={() => setFilterGroupId('all')}
                      >
                        {t('modelPlaza.filters.all')}
                      </button>
                      {groupOptions.map((g) => {
                        const enabled = filterRate === 'all' || g.rates.includes(filterRate)
                        return (
                          <button
                            key={g.id}
                            type="button"
                            className={`plaza-chip ${filterGroupId === g.id ? 'chip-tinted-active' : 'chip-tinted'}`}
                            style={{ '--chip-accent': platformAccentColor(g.platform) } as React.CSSProperties}
                            aria-pressed={filterGroupId === g.id}
                            disabled={!enabled}
                            onClick={() => setFilterGroupId(g.id)}
                          >
                            {g.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="plaza-rate-search-row">
                    <div className="plaza-desktop-filter plaza-filter-row" style={{ flex: 1, minWidth: 0 }}>
                      <span className="plaza-filter-label">{t('modelPlaza.filters.rateLabel')}</span>
                      <div className="plaza-filter-chips">
                        <button
                          type="button"
                          className={`plaza-chip ${filterRate === 'all' ? 'chip-active' : 'chip-neutral'}`}
                          aria-pressed={filterRate === 'all'}
                          onClick={() => setFilterRate('all')}
                        >
                          {t('modelPlaza.filters.all')}
                        </button>
                        {rates.map((r) => {
                          const enabled = groupOptions.some(
                            (g) => g.rates.includes(r) && (filterGroupId === 'all' || g.id === filterGroupId),
                          )
                          return (
                            <button
                              key={r}
                              type="button"
                              className={`plaza-chip is-mono ${filterRate === r ? 'chip-active' : 'chip-neutral'}`}
                              aria-pressed={filterRate === r}
                              disabled={!enabled}
                              onClick={() => setFilterRate(r)}
                            >
                              {r}x
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="plaza-search-inline">
                      <Search size={14} className="plaza-search-icon" />
                      <input
                        value={filterSearch}
                        data-search-input
                        type="search"
                        placeholder={t('modelPlaza.filters.searchPlaceholder')}
                        aria-label={t('modelPlaza.filters.searchPlaceholder')}
                        onChange={(e) => setFilterSearch(e.target.value)}
                      />
                      {filterSearch ? (
                        <button
                          type="button"
                          className="plaza-search-clear"
                          aria-label={t('common.reset')}
                          onClick={() => setFilterSearch('')}
                        >
                          <X size={13} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {selectedModelCards.length > 0 ? (
                  <>
                    <div className="plaza-results-heading">
                      <p>
                        {t('modelPlaza.cards.modelCount', {
                          count: selectedModelCards.length,
                          groups: filteredSelectedGroups.length,
                        })}
                      </p>
                      <div className="plaza-results-controls">
                        {viewMode === 'list' && hasMultiGroupCards ? (
                          <button
                            type="button"
                            className="plaza-view-toggle-btn"
                            aria-pressed={expandAllGroups}
                            onClick={() => setExpandAllGroups((v) => !v)}
                          >
                            {expandAllGroups
                              ? isZh
                                ? '仅看最优档'
                                : 'Best rate only'
                              : isZh
                                ? '展开全部分组'
                                : 'Expand all groups'}
                          </button>
                        ) : null}
                        <div
                          className="plaza-view-switch"
                          role="group"
                          aria-label={isZh ? '切换展示方式' : 'Switch view mode'}
                        >
                          <button
                            type="button"
                            className="plaza-view-switch-btn"
                            aria-pressed={viewMode === 'list'}
                            onClick={() => setViewMode('list')}
                          >
                            <List size={13} />
                            <span>{isZh ? '列表对比' : 'Table'}</span>
                          </button>
                          <button
                            type="button"
                            className="plaza-view-switch-btn"
                            aria-pressed={viewMode === 'card'}
                            onClick={() => setViewMode('card')}
                          >
                            <LayoutGrid size={13} />
                            <span>{isZh ? '卡片' : 'Cards'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {viewMode === 'list' ? (
                      <PlazaModelComparisonTable
                        cards={selectedModelCards.slice(0, visibleCount)}
                        comparisonKeys={comparisonKeys}
                        expandAll={expandAllGroups}
                        onCompare={addComparison}
                        onInspect={openDetails}
                        onConnect={connectOffer}
                      />
                    ) : (
                      <div className="plaza-model-grid">
                        {selectedModelCards.slice(0, visibleCount).map((card) => (
                          <PlazaModelCard
                            key={card.name}
                            card={card}
                            compact
                            addToComparison
                            selected={card.offers.every((o) => comparisonKeys.includes(o.key))}
                            onSelect={() => addComparison(card)}
                            onInspect={() => openDetails(card)}
                          />
                        ))}
                      </div>
                    )}

                    {visibleCount < selectedModelCards.length ? (
                      <div className="plaza-more-models-wrap">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setVisibleCount((c) => c + 24)}
                        >
                          {t('modelPlaza.cards.moreModels')}
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="plaza-state">
                    <p>{filtersActive ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty')}</p>
                    {filtersActive ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setFilterGroupId('all')
                          setFilterRate('all')
                          setFilterSearch('')
                        }}
                      >
                        {t('common.reset')}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {embedded && response?.description?.trim() ? (
                <div className="platform-description">
                  <Markdown source={response.description} />
                </div>
              ) : null}
              {!isAuthenticated ? <p className="anonymous-hint">{t('modelPlaza.anonymousHint')}</p> : null}

              {quickMatches.length > 0 ? (
                <section className="quick-match-section" aria-label={isZh ? '即时匹配模型' : 'Matching models'}>
                  <div className="quick-match-heading">
                    <span>
                      {isZh ? (
                        <>
                          匹配 <b>{quickMatches.length}</b> 个模型
                        </>
                      ) : (
                        <>
                          <b>{quickMatches.length}</b> matching models
                        </>
                      )}
                    </span>
                    <button type="button" className="quick-match-clear" onClick={() => setSearch('')}>
                      {isZh ? '清除搜索' : 'Clear search'}
                    </button>
                  </div>
                  <div className="quick-match-grid pearl-stagger">
                    {quickMatches.slice(0, 12).map((card) => (
                      <article key={card.name} className="quick-match-card">
                        <div className="quick-match-top">
                          <strong>{card.name}</strong>
                          <span className="quick-match-offers">
                            {isZh ? `${card.offers.length} 档分组` : `${card.offers.length} groups`}
                          </span>
                        </div>
                        <div className="quick-match-groups">
                          {card.offers.slice(0, 3).map((offer) => (
                            <span key={offer.key} className="quick-match-tag">
                              {offer.group.name} · {offer.rate}×
                            </span>
                          ))}
                        </div>
                        <div className="quick-match-actions">
                          {card.offers[0] ? (
                            <button
                              type="button"
                              className="quick-match-btn is-primary"
                              disabled={query.isFetching || query.isError}
                              onClick={() => connectOffer(card.offers[0])}
                            >
                              {isZh ? '立即接入' : 'Connect'}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="quick-match-btn"
                            onClick={() => addComparison(card)}
                          >
                            {isZh ? '加入比价' : 'Compare'}
                          </button>
                          <button
                            type="button"
                            className="quick-match-btn"
                            onClick={() => openDetails(card)}
                          >
                            {isZh ? '查看详情' : 'Details'}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}

              {platforms.length > 0 ? (
                <div className="platform-grid pearl-stagger">
                  {platforms.map((platform) => {
                    const chips = previewModels(platform, 2)
                    const extraCount = Math.max(0, platform.modelCount - chips.length)
                    return (
                      <button
                        key={platform.key}
                        type="button"
                        data-platform={platform.key}
                        className="platform-card"
                        style={{ '--platform-color': platform.color } as React.CSSProperties}
                        onClick={() => openPlatform(platform.key)}
                      >
                        <span className="platform-watermark pearl-card-topo" aria-hidden="true">
                          <PlatformIcon platform={platform.key} size="xl" />
                        </span>
                        <span className="platform-card-top">
                          <span className="platform-brand-row">
                            <span className="platform-tiny-mark">
                              <PlatformIcon platform={platform.key} size="lg" />
                            </span>
                            <strong>{platform.label}</strong>
                          </span>
                          <ArrowUpRight className="platform-arrow" size={17} />
                        </span>
                        <span className="platform-models" title={chips.join(' / ')}>
                          {chips.map((name) => (
                            <span key={name} className="platform-model-chip">
                              {name}
                            </span>
                          ))}
                          {extraCount > 0 ? (
                            <span className="platform-model-more">+{extraCount}</span>
                          ) : null}
                        </span>
                        <span className="platform-card-bottom">
                          <span>
                            <b>{platform.modelCount}</b> {isZh ? '个模型' : 'models'}
                          </span>
                          <span>
                            {isZh ? `${platform.groups.length} 个分组` : `${platform.groups.length} groups`}{' '}
                            <ChevronRight size={13} />
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="plaza-state">
                  <p>{search ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty')}</p>
                  {search ? (
                    <button type="button" className="btn btn-secondary" onClick={() => setSearch('')}>
                      {t('common.reset')}
                    </button>
                  ) : null}
                </div>
              )}
            </>
          )}
        </div>

        {comparisonEntries.length > 0 ? (
          <PearlModelComparison
            entries={comparisonEntries}
            refreshing={query.isFetching}
            error={query.isError}
            onRemove={removeComparison}
            onClear={clearComparison}
            onConnect={connectOffer}
            onRetry={() => void query.refetch()}
          />
        ) : null}
      </div>

      <UiDrawer
        open={detailsOpen}
        side="right"
        onOpenChange={setDetailsOpen}
        title={detailsName}
        pager={
          detailsIndex >= 0
            ? {
                current: detailsIndex + 1,
                total: detailStepperCards.length,
                prevLabel: isZh ? '上一个' : 'Prev',
                nextLabel: isZh ? '下一个' : 'Next',
              }
            : undefined
        }
        onPrev={() => {
          if (detailsIndex > 0) stepDetailsCard(detailsIndex - 1)
        }}
        onNext={() => {
          if (detailsIndex >= 0 && detailsIndex < detailStepperCards.length - 1) {
            stepDetailsCard(detailsIndex + 1)
          }
        }}
      >
        {detailsCard ? (
          <PlazaModelCard
            card={detailsCard}
            connectable={!query.isFetching && !query.isError}
            onConnect={connectOffer}
          />
        ) : (
          <div className="plaza-state">
            <p>{isZh ? '当前价卡已不包含此报价' : 'This offer is no longer in the current price card'}</p>
            <button type="button" className="back-button" onClick={() => void query.refetch()}>
              {isZh ? '刷新价格' : 'Refresh prices'}
            </button>
          </div>
        )}
      </UiDrawer>
    </section>
  )
}

export function ModelPlazaPage() {
  const { t } = useLocale()
  const location = useLocation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const embedded = isAuthenticated && location.pathname !== '/catalog'

  if (embedded) {
    return (
      <PearlWorkspaceShell defaultTitle={t('modelPlaza.title')}>
        <PlazaWorkspaceBody embedded />
      </PearlWorkspaceShell>
    )
  }

  return (
    <PublicSiteLayout label="MODELS / 02">
      <div className="oh-public-models">
        <PlazaWorkspaceBody embedded={false} />
      </div>
    </PublicSiteLayout>
  )
}
