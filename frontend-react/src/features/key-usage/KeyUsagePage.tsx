/**
 * /key-usage — batch 1. Vue counterpart: views/KeyUsageView.vue.
 * Data: gateway GET /v1/usage via keyUsage domain (Bearer = user API key,
 * never stored). Copy: existing keyUsage.* i18n keys only.
 */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { cleanApiKeyInput, keyUsageDomain, type KeyUsageQuery } from '@/api/domains/keyUsage'
import type { KeyUsageResponse } from '@/api/contracts/keyUsage'
import { useLocale } from '@/app/useLocale'
import { browserTimezone, fmtNum, formatDateLocalInput, usd } from '@/lib/format'

type RangeKey = 'today' | '7d' | '30d' | 'custom'

function buildQuery(range: RangeKey, customStart: string, customEnd: string, days: 7 | 30 | 90): KeyUsageQuery {
  const now = new Date()
  if (range === 'custom' && customStart && customEnd) {
    return { startDate: customStart, endDate: customEnd, days, timezone: browserTimezone() }
  }
  const end = formatDateLocalInput(now)
  const start =
    range === 'today'
      ? end
      : formatDateLocalInput(new Date(now.getTime() - (range === '7d' ? 7 : 30) * 86_400_000))
  return { startDate: start, endDate: end, days, timezone: browserTimezone() }
}

function StatGrid({ items }: { items: Array<{ label: string; value: string }> }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
        gap: 12,
      }}
    >
      {items.map((item) => (
        <div key={item.label} className="glass" style={{ padding: '14px 16px', borderRadius: 16 }}>
          <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 5 }}>{item.label}</div>
          <div style={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>{item.value}</div>
        </div>
      ))}
    </div>
  )
}

function Results({ data }: { data: KeyUsageResponse }) {
  const { t, locale } = useLocale()
  const usage = data.usage ?? {}
  const today = usage.today ?? {}
  const total = usage.total ?? {}

  const detail: Array<{ label: string; value: string }> = []
  if (data.mode === 'quota_limited' && data.quota) {
    detail.push({
      label: t('keyUsage.remainingQuota'),
      value: `${usd(data.quota.remaining)} / ${usd(data.quota.limit)}`,
    })
  }
  if (data.subscription) {
    const sub = data.subscription
    detail.push(
      { label: t('keyUsage.limitDaily'), value: `${usd(sub.daily_usage_usd)} / ${usd(sub.daily_limit_usd)}` },
      { label: t('keyUsage.limitWeekly'), value: `${usd(sub.weekly_usage_usd)} / ${usd(sub.weekly_limit_usd)}` },
      { label: t('keyUsage.limitMonthly'), value: `${usd(sub.monthly_usage_usd)} / ${usd(sub.monthly_limit_usd)}` },
    )
    if (sub.expires_at) {
      detail.push({
        label: t('keyUsage.subscriptionExpires'),
        value: new Date(sub.expires_at).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US'),
      })
    }
  } else if (data.balance !== null && data.balance !== undefined) {
    detail.push({ label: t('keyUsage.walletBalance'), value: usd(data.balance) })
  }
  if (data.remaining !== null && data.remaining !== undefined) {
    detail.push({ label: t('keyUsage.remainingQuota'), value: usd(data.remaining) })
  }
  if (data.expires_at) {
    const daysLeft = data.days_until_expiry
    detail.push({
      label: t('keyUsage.expiresAt'),
      value:
        new Date(data.expires_at).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US') +
        (daysLeft !== undefined && daysLeft > 0
          ? ` ${t('keyUsage.daysLeft', { days: daysLeft })}`
          : daysLeft === 0
            ? ` ${t('keyUsage.todayExpires')}`
            : ''),
    })
  }
  for (const rl of data.rate_limits ?? []) {
    detail.push({
      label: `${t('keyUsage.usedQuota')} (${rl.window})`,
      value: `${usd(rl.used)} / ${usd(rl.limit)}`,
    })
  }

  const stats = [
    { label: t('keyUsage.todayRequests'), value: fmtNum(today.requests) },
    { label: t('keyUsage.todayInputTokens'), value: fmtNum(today.input_tokens) },
    { label: t('keyUsage.todayOutputTokens'), value: fmtNum(today.output_tokens) },
    { label: t('keyUsage.todayTokens'), value: fmtNum(today.total_tokens) },
    { label: t('keyUsage.todayCacheCreation'), value: fmtNum(today.cache_creation_tokens) },
    { label: t('keyUsage.todayCacheRead'), value: fmtNum(today.cache_read_tokens) },
    { label: t('keyUsage.todayCost'), value: usd(today.actual_cost) },
    { label: t('keyUsage.rpmTpm'), value: `${usage.rpm ?? 0} / ${usage.tpm ?? 0}` },
    { label: t('keyUsage.totalRequests'), value: fmtNum(total.requests) },
    { label: t('keyUsage.totalInputTokens'), value: fmtNum(total.input_tokens) },
    { label: t('keyUsage.totalOutputTokens'), value: fmtNum(total.output_tokens) },
    { label: t('keyUsage.totalTokensLabel'), value: fmtNum(total.total_tokens) },
    { label: t('keyUsage.totalCacheCreation'), value: fmtNum(total.cache_creation_tokens) },
    { label: t('keyUsage.totalCacheRead'), value: fmtNum(total.cache_read_tokens) },
    { label: t('keyUsage.totalCost'), value: usd(total.actual_cost) },
    {
      label: t('keyUsage.avgDuration'),
      value: usage.average_duration_ms ? `${Math.round(usage.average_duration_ms)} ms` : '-',
    },
  ]

  return (
    <div style={{ display: 'grid', gap: 26, marginTop: 26 }}>
      {detail.length ? (
        <section>
          <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>{t('keyUsage.detailInfo')}</h2>
          <StatGrid items={detail} />
        </section>
      ) : null}
      <section>
        <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>{t('keyUsage.tokenStats')}</h2>
        <StatGrid items={stats} />
      </section>
      <section className="glass" style={{ padding: '20px 22px' }}>
        <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{t('keyUsage.dailyDetail')}</h2>
        {data.daily_usage?.length ? (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t('keyUsage.date')}</th>
                  <th className="num">{t('keyUsage.requests')}</th>
                  <th className="num">{t('keyUsage.inputTokens')}</th>
                  <th className="num">{t('keyUsage.outputTokens')}</th>
                  <th className="num">{t('keyUsage.cacheReadTokens')}</th>
                  <th className="num">{t('keyUsage.cacheWriteTokens')}</th>
                  <th className="num">{t('keyUsage.cost')}</th>
                </tr>
              </thead>
              <tbody>
                {data.daily_usage.map((row) => (
                  <tr key={row.date}>
                    <td>{row.date}</td>
                    <td className="num">{fmtNum(row.requests)}</td>
                    <td className="num">{fmtNum(row.input_tokens)}</td>
                    <td className="num">{fmtNum(row.output_tokens)}</td>
                    <td className="num">{fmtNum(row.cache_read_tokens)}</td>
                    <td className="num">{fmtNum(row.cache_creation_tokens)}</td>
                    <td className="num">{usd(row.actual_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ color: 'var(--muted)', margin: 0 }}>{t('keyUsage.noDailyUsage')}</p>
        )}
      </section>
      {data.model_stats?.length ? (
        <section className="glass" style={{ padding: '20px 22px' }}>
          <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{t('keyUsage.modelStats')}</h2>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>{t('keyUsage.model')}</th>
                  <th className="num">{t('keyUsage.requests')}</th>
                  <th className="num">{t('keyUsage.inputTokens')}</th>
                  <th className="num">{t('keyUsage.outputTokens')}</th>
                  <th className="num">{t('keyUsage.cacheCreationTokens')}</th>
                  <th className="num">{t('keyUsage.cacheReadTokens')}</th>
                  <th className="num">{t('keyUsage.totalTokens')}</th>
                  <th className="num">{t('keyUsage.cost')}</th>
                </tr>
              </thead>
              <tbody>
                {data.model_stats.map((row) => (
                  <tr key={row.model}>
                    <td style={{ overflowWrap: 'anywhere' }}>{row.model}</td>
                    <td className="num">{fmtNum(row.requests)}</td>
                    <td className="num">{fmtNum(row.input_tokens)}</td>
                    <td className="num">{fmtNum(row.output_tokens)}</td>
                    <td className="num">{fmtNum(row.cache_creation_tokens)}</td>
                    <td className="num">{fmtNum(row.cache_read_tokens)}</td>
                    <td className="num">{fmtNum(row.total_tokens)}</td>
                    <td className="num">{usd(row.actual_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  )
}

export function KeyUsagePage() {
  const { t } = useLocale()
  const [apiKey, setApiKey] = useState('')
  const [keyVisible, setKeyVisible] = useState(false)
  const [range, setRange] = useState<RangeKey>('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [days, setDays] = useState<7 | 30 | 90>(30)
  const [notice, setNotice] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (input: { key: string; query: KeyUsageQuery }) =>
      keyUsageDomain.getKeyUsage(input.key, input.query),
  })

  const runQuery = (nextRange: RangeKey, nextDays: 7 | 30 | 90) => {
    const key = cleanApiKeyInput(apiKey)
    if (!key) {
      setNotice(t('keyUsage.enterApiKey'))
      return
    }
    if (key !== apiKey) setApiKey(key)
    setNotice(null)
    mutation.mutate({ key, query: buildQuery(nextRange, customStart, customEnd, nextDays) })
  }

  const ranges: Array<{ key: RangeKey; label: string }> = [
    { key: 'today', label: t('keyUsage.dateRangeToday') },
    { key: '7d', label: t('keyUsage.dateRange7d') },
    { key: '30d', label: t('keyUsage.dateRange30d') },
    { key: 'custom', label: t('keyUsage.dateRangeCustom') },
  ]

  return (
    <section style={{ maxWidth: 920, margin: '0 auto' }}>
      <header className="page-head" style={{ textAlign: 'center' }}>
        <div className="page-kicker">Key Usage</div>
        <h1 className="page-title">{t('keyUsage.title')}</h1>
        <p className="page-sub" style={{ margin: '0 auto' }}>
          {t('keyUsage.subtitle')}
        </p>
      </header>

      <form
        className="glass"
        style={{ padding: 22 }}
        onSubmit={(e) => {
          e.preventDefault()
          runQuery(range, days)
        }}
      >
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            type={keyVisible ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={t('keyUsage.placeholder')}
            aria-label={t('keyUsage.placeholder')}
            autoComplete="off"
            spellCheck={false}
            style={{
              flex: '1 1 320px',
              border: '1px solid var(--glass-edge)',
              borderRadius: 999,
              padding: '11px 18px',
              background: 'transparent',
              fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
            }}
          />
          <button type="button" className="btn" onClick={() => setKeyVisible((v) => !v)}>
            {keyVisible ? '•••' : 'abc'}
          </button>
          <button type="submit" className="btn btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? t('keyUsage.querying') : t('keyUsage.query')}
          </button>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '12px 2px 0' }}>
          {t('keyUsage.privacyNote')}
        </p>

        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginTop: 18,
          }}
        >
          <span style={{ color: 'var(--muted)', fontSize: 13 }}>{t('keyUsage.dateRange')}</span>
          {ranges.map((r) => (
            <button
              key={r.key}
              type="button"
              className="chip"
              aria-pressed={range === r.key}
              onClick={() => {
                setRange(r.key)
                if (r.key !== 'custom' && mutation.data) runQuery(r.key, days)
              }}
            >
              {r.label}
            </button>
          ))}
          {range === 'custom' ? (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label={t('keyUsage.date')}
                style={{ border: '1px solid var(--glass-edge)', borderRadius: 999, padding: '6px 12px', background: 'transparent' }}
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label={t('keyUsage.date')}
                style={{ border: '1px solid var(--glass-edge)', borderRadius: 999, padding: '6px 12px', background: 'transparent' }}
              />
              <button type="button" className="btn btn-sm" onClick={() => runQuery('custom', days)}>
                {t('keyUsage.apply')}
              </button>
            </>
          ) : null}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                className="chip"
                aria-pressed={days === d}
                onClick={() => {
                  setDays(d)
                  if (mutation.data) runQuery(range, d)
                }}
              >
                {t(d === 7 ? 'keyUsage.dateRange7d' : d === 30 ? 'keyUsage.dateRange30d' : 'keyUsage.dateRange90d')}
              </button>
            ))}
          </span>
        </div>
      </form>

      {notice ? (
        <div className="glass" role="status" style={{ padding: '14px 20px', marginTop: 18 }}>
          {notice}
        </div>
      ) : null}
      {mutation.isPending ? (
        <div className="glass state-view" style={{ marginTop: 18 }} role="status">
          <div className="spinner" aria-hidden="true" />
          <p>{t('keyUsage.querying')}</p>
        </div>
      ) : null}
      {mutation.isError ? (
        <div className="glass state-view" style={{ marginTop: 18 }} role="alert">
          <h2>{t('keyUsage.queryFailed')}</h2>
          <p>{mutation.error instanceof Error || typeof mutation.error === 'object' ? ((mutation.error as { message?: string })?.message ?? t('keyUsage.queryFailedRetry')) : t('keyUsage.queryFailedRetry')}</p>
        </div>
      ) : null}
      {mutation.data && !mutation.isPending ? <Results data={mutation.data} /> : null}
    </section>
  )
}
