/**
 * /model-plaza (alias /catalog) — batch 1.
 * Vue counterpart: views/ModelPlazaView.vue + ui/pearl PearlModelPlaza.
 * Data: GET /model-plaza via catalog domain (60s stale, mirrors Vue cache TTL).
 * Copy: existing modelPlaza.* i18n keys only.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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
        <div style={{ color: 'var(--muted)', fontSize: 12 }}>{model.platform}</div>
      </td>
      <td className="num">{p ? perMillion(p.input_price) : t('modelPlaza.detail.noPricing')}</td>
      <td className="num">{p ? perMillion(p.output_price) : '-'}</td>
      <td className="num">{p ? perMillion(p.cache_read_price) : '-'}</td>
      <td className="num">{p ? perMillion(p.cache_write_price) : '-'}</td>
      <td className="num" style={{ color: 'var(--muted)' }}>
        {official ? perMillion(official.input_price) : '-'}
      </td>
      <td className="num">
        ×{effectiveRate(group)}
        {group.user_rate_multiplier !== undefined ? (
          <div style={{ color: 'var(--accent)', fontSize: 12 }}>{t('modelPlaza.cards.customRate')}</div>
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
    <section>
      <header className="page-head">
        <div className="page-kicker">Models</div>
        <h1 className="page-title">{t('modelPlaza.title')}</h1>
        <p className="page-sub">{t('modelPlaza.description')}</p>
        {!isAuthenticated ? (
          <p className="page-sub" style={{ marginTop: 8 }}>
            {t('modelPlaza.anonymousHint')}
          </p>
        ) : null}
      </header>

      <div
        className="glass"
        style={{
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
          alignItems: 'center',
          padding: 14,
          marginBottom: 22,
        }}
      >
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('modelPlaza.filters.searchPlaceholder')}
          aria-label={t('modelPlaza.filters.searchPlaceholder')}
          style={{
            flex: '1 1 240px',
            border: '1px solid var(--glass-edge)',
            borderRadius: 999,
            padding: '9px 16px',
            background: 'transparent',
          }}
        />
        <button
          type="button"
          className="chip"
          aria-pressed={platform === ''}
          onClick={() => setPlatform('')}
        >
          {t('modelPlaza.filters.all')}
        </button>
        {platforms.map((p) => (
          <button
            key={p}
            type="button"
            className="chip"
            aria-pressed={platform === p}
            onClick={() => setPlatform(platform === p ? '' : p)}
          >
            {p}
          </button>
        ))}
      </div>

      {query.isPending ? <LoadingView /> : null}
      {query.isError ? (
        <ErrorView title={t('modelPlaza.loadFailed')} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data ? (
        <>
          {query.data.description?.trim() ? (
            <div className="glass" style={{ padding: '18px 24px', marginBottom: 22 }}>
              <Markdown source={query.data.description} />
            </div>
          ) : null}
          {visible.length === 0 ? (
            <EmptyView title={search ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty')}>
              {search ? (
                <button type="button" className="btn" onClick={() => setSearch('')}>
                  {t('common.reset')}
                </button>
              ) : null}
            </EmptyView>
          ) : (
            <div style={{ display: 'grid', gap: 22 }}>
              {visible.map(({ group, models }) => (
                <article key={group.id} className="glass" style={{ padding: '22px 24px' }}>
                  <header
                    style={{
                      display: 'flex',
                      gap: 12,
                      flexWrap: 'wrap',
                      alignItems: 'baseline',
                      marginBottom: 6,
                    }}
                  >
                    <h2 style={{ margin: 0, fontSize: 20 }}>{group.name}</h2>
                    <span style={{ color: 'var(--muted)', fontSize: 13 }}>{group.platform}</span>
                    <span style={{ color: 'var(--accent)', fontWeight: 650 }}>
                      {t('modelPlaza.table.rate')} ×{effectiveRate(group)}
                    </span>
                    {group.is_exclusive ? (
                      <span className="chip" aria-pressed="true">
                        {t('modelPlaza.badges.exclusive')}
                      </span>
                    ) : null}
                    {group.subscription_type === 'subscription' ? (
                      <span className="chip" aria-pressed="true">
                        {t('modelPlaza.badges.subscription')}
                      </span>
                    ) : null}
                  </header>
                  {group.description ? (
                    <p style={{ color: 'var(--muted)', margin: '0 0 10px', lineHeight: 1.65 }}>
                      {group.description}
                    </p>
                  ) : null}
                  {group.peak_rate_enabled ? (
                    <p style={{ color: 'var(--muted)', margin: '0 0 10px', fontSize: 13 }}>
                      {t('modelPlaza.detail.peakNote', {
                        window: `${group.peak_start}–${group.peak_end}`,
                        multiplier: group.peak_rate_multiplier,
                      })}
                    </p>
                  ) : null}
                  {models.length === 0 ? (
                    <p style={{ color: 'var(--muted)' }}>{t('modelPlaza.detail.noModels')}</p>
                  ) : (
                    <div className="table-wrap">
                      <table className="data">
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
                            <ModelRow key={`${group.id}-${m.platform}-${m.name}`} model={m} group={group} />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  )
}
