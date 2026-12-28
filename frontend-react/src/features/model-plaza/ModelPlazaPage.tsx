/**
 * /model-plaza (alias /catalog) — batch 1.
 * Vue counterpart: views/ModelPlazaView.vue + ui/pearl PearlModelPlaza.
 * Data: GET /model-plaza via catalog domain (60s stale, mirrors Vue cache TTL).
 * Copy: existing modelPlaza.* i18n keys only.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  UiAlert,
  UiBadge,
  UiButton,
  UiInput,
  UiPageHeader,
  UiPanel,
  UiSegmentedControl,
} from '@ai-design-system/react/primitives'
import { catalogDomain } from '@/api/domains/catalog'
import type { ModelPlazaGroup, PlazaModel } from '@/api/contracts/catalog'
import { EmptyView, ErrorView, LoadingView } from '@/components/StateViews'
import { Markdown } from '@/components/Markdown'
import { useLocale } from '@/app/useLocale'
import { perMillion } from '@/lib/format'
import { useAuthStore } from '@/stores/auth'

function effectiveRate(group: ModelPlazaGroup): number {
  return group.user_rate_multiplier ?? group.rate_multiplier
}

function ModelRow({ model, group }: { model: PlazaModel; group: ModelPlazaGroup }) {
  const { t } = useLocale()
  const p = model.pricing
  const official = model.official_pricing
  return (
    <tr>
      <td>
        <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{model.name}</div>
        <div className="react-muted-note">{model.platform}</div>
      </td>
      <td className="num">{p ? perMillion(p.input_price) : t('modelPlaza.detail.noPricing')}</td>
      <td className="num">{p ? perMillion(p.output_price) : '-'}</td>
      <td className="num">{p ? perMillion(p.cache_read_price) : '-'}</td>
      <td className="num">{p ? perMillion(p.cache_write_price) : '-'}</td>
      <td className="num">{official ? perMillion(official.input_price) : '-'}</td>
      <td className="num">
        <UiBadge variant="quiet" tone={group.user_rate_multiplier !== undefined ? 'accent' : 'neutral'} mono>
          ×{effectiveRate(group)}
        </UiBadge>
        {group.user_rate_multiplier !== undefined ? (
          <div className="react-muted-note">{t('modelPlaza.cards.customRate')}</div>
        ) : null}
      </td>
    </tr>
  )
}

export function ModelPlazaPage() {
  const { t } = useLocale()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [search, setSearch] = useState('')
  const [platform, setPlatform] = useState<string>('')

  const query = useQuery({
    queryKey: ['model-plaza', isAuthenticated],
    queryFn: ({ signal }) => catalogDomain.getModelPlaza({ signal }),
    staleTime: 60_000,
    retry: false,
  })

  const groups = useMemo(() => query.data?.groups ?? [], [query.data])
  const platforms = useMemo(
    () => Array.from(new Set(groups.map((g) => g.platform).filter(Boolean))).sort(),
    [groups],
  )
  const platformOptions = useMemo(
    () => [
      { value: '', label: t('modelPlaza.filters.all') },
      ...platforms.map((p) => ({ value: p, label: p })),
    ],
    [platforms, t],
  )

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return groups
      .filter((g) => !platform || g.platform === platform)
      .map((g) => ({
        group: g,
        models: term
          ? g.models.filter(
              (m) =>
                m.name.toLowerCase().includes(term) ||
                g.name.toLowerCase().includes(term) ||
                m.platform.toLowerCase().includes(term),
            )
          : g.models,
      }))
      .filter(({ group, models }) => models.length > 0 || (!term && group.models.length === 0))
  }, [groups, platform, search])

  return (
    <section className="react-stack">
      <UiPageHeader
        eyebrow="Models"
        title={t('modelPlaza.title')}
        description={t('modelPlaza.description')}
      />

      {!isAuthenticated ? (
        <UiAlert tone="info" compact title={t('modelPlaza.anonymousHint')} />
      ) : null}

      <UiPanel>
        <div className="react-toolbar">
          <div className="react-toolbar-grow">
            <UiInput
              type="search"
              value={search}
              onValueChange={setSearch}
              placeholder={t('modelPlaza.filters.searchPlaceholder')}
              aria-label={t('modelPlaza.filters.searchPlaceholder')}
            />
          </div>
          <UiSegmentedControl
            size="sm"
            block="responsive"
            label={t('modelPlaza.filters.all')}
            options={platformOptions}
            value={platform}
            onValueChange={(val) => setPlatform(String(val))}
          />
        </div>
      </UiPanel>

      {query.isPending ? <LoadingView variant="page" /> : null}
      {query.isError ? (
        <ErrorView title={t('modelPlaza.loadFailed')} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data ? (
        <>
          {query.data.description?.trim() ? (
            <UiPanel>
              <Markdown source={query.data.description} />
            </UiPanel>
          ) : null}
          {visible.length === 0 ? (
            <EmptyView
              title={search ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty')}
              illustration={search ? 'search' : 'empty'}
            >
              {search ? (
                <UiButton variant="outline" onClick={() => setSearch('')}>
                  {t('common.reset')}
                </UiButton>
              ) : null}
            </EmptyView>
          ) : (
            <div className="react-stack">
              {visible.map(({ group, models }) => (
                <UiPanel
                  key={group.id}
                  title={group.name}
                  description={group.description || undefined}
                  actions={
                    <div className="react-group-meta">
                      <UiBadge variant="quiet" tone="neutral">
                        {group.platform}
                      </UiBadge>
                      <UiBadge
                        variant="compound"
                        prefix={t('modelPlaza.table.rate')}
                        tone="accent"
                        mono
                      >
                        ×{effectiveRate(group)}
                      </UiBadge>
                      {group.is_exclusive ? (
                        <UiBadge variant="dot" tone="info">
                          {t('modelPlaza.badges.exclusive')}
                        </UiBadge>
                      ) : null}
                      {group.subscription_type === 'subscription' ? (
                        <UiBadge variant="dot" tone="success">
                          {t('modelPlaza.badges.subscription')}
                        </UiBadge>
                      ) : null}
                    </div>
                  }
                >
                  {group.peak_rate_enabled ? (
                    <p className="react-muted-note" style={{ marginBottom: 'var(--ui-space-3)' }}>
                      {t('modelPlaza.detail.peakNote', {
                        window: `${group.peak_start}–${group.peak_end}`,
                        multiplier: group.peak_rate_multiplier,
                      })}
                    </p>
                  ) : null}
                  {models.length === 0 ? (
                    <p className="react-muted-note">{t('modelPlaza.detail.noModels')}</p>
                  ) : (
                    <div className="react-table-wrap">
                      <table className="react-table">
                        <thead>
                          <tr>
                            <th>{t('modelPlaza.table.model')}</th>
                            <th className="num">
                              {t('modelPlaza.table.input')} ({t('modelPlaza.table.unitPerMillion')})
                            </th>
                            <th className="num">{t('modelPlaza.table.output')}</th>
                            <th className="num">
                              {t('modelPlaza.table.cache')}
                              {t('modelPlaza.table.cacheRead')}
                            </th>
                            <th className="num">
                              {t('modelPlaza.table.cache')}
                              {t('modelPlaza.table.cacheWrite')}
                            </th>
                            <th className="num">
                              {t('modelPlaza.table.officialPrice')} · {t('modelPlaza.table.input')}
                            </th>
                            <th className="num">{t('modelPlaza.table.rate')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {models.map((m) => (
                            <ModelRow
                              key={`${group.id}-${m.platform}-${m.name}`}
                              model={m}
                              group={group}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </UiPanel>
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  )
}
