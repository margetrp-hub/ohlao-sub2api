/**
 * /key-usage — batch 1. Vue counterpart: views/KeyUsageView.vue.
 * Data: gateway GET /v1/usage via keyUsage domain (Bearer = user API key,
 * never stored). Copy: existing keyUsage.* i18n keys only.
 */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Eye, EyeOff } from 'lucide-react'
import {
  UiAlert,
  UiButton,
  UiInput,
  UiPageHeader,
  UiPanel,
  UiSegmentedControl,
} from '@ai-design-system/react/primitives'
import { UiDateRangePicker, UiStatCard } from '@ai-design-system/react/domain'
import { cleanApiKeyInput, keyUsageDomain, type KeyUsageQuery } from '@/api/domains/keyUsage'
import type { KeyUsageResponse } from '@/api/contracts/keyUsage'
import { LoadingView } from '@/components/StateViews'
import { useLocale } from '@/app/useLocale'
import { browserTimezone, fmtNum, formatDateLocalInput, usd } from '@/lib/format'

type RangeKey = 'today' | '7d' | '30d' | 'custom'

function buildQuery(
  range: RangeKey,
  customStart: string,
  customEnd: string,
  days: 7 | 30 | 90,
): KeyUsageQuery {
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
    <div className="react-stat-grid">
      {items.map((item) => (
        <UiStatCard key={item.label} label={item.label} value={item.value} />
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
    <div className="react-stack">
      {detail.length ? (
        <UiPanel title={t('keyUsage.detailInfo')}>
          <StatGrid items={detail} />
        </UiPanel>
      ) : null}

      <UiPanel title={t('keyUsage.tokenStats')}>
        <StatGrid items={stats} />
      </UiPanel>

      <UiPanel title={t('keyUsage.dailyDetail')}>
        {data.daily_usage?.length ? (
          <div className="react-table-wrap">
            <table className="react-table">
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
          <p className="react-muted-note">{t('keyUsage.noDailyUsage')}</p>
        )}
      </UiPanel>

      {data.model_stats?.length ? (
        <UiPanel title={t('keyUsage.modelStats')}>
          <div className="react-table-wrap">
            <table className="react-table">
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
        </UiPanel>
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

  const rangeOptions = [
    { value: 'today', label: t('keyUsage.dateRangeToday') },
    { value: '7d', label: t('keyUsage.dateRange7d') },
    { value: '30d', label: t('keyUsage.dateRange30d') },
    { value: 'custom', label: t('keyUsage.dateRangeCustom') },
  ]

  const dayOptions = [
    { value: 7, label: t('keyUsage.dateRange7d') },
    { value: 30, label: t('keyUsage.dateRange30d') },
    { value: 90, label: t('keyUsage.dateRange90d') },
  ]

  return (
    <section className="react-stack react-key-usage-container">
      <UiPageHeader
        eyebrow="Key Usage"
        title={t('keyUsage.title')}
        description={t('keyUsage.subtitle')}
      />

      <UiPanel>
        <form
          className="react-stack"
          onSubmit={(e) => {
            e.preventDefault()
            runQuery(range, days)
          }}
        >
          <div className="react-toolbar">
            <div className="react-toolbar-grow">
              <UiInput
                type={keyVisible ? 'text' : 'password'}
                value={apiKey}
                onValueChange={setApiKey}
                placeholder={t('keyUsage.placeholder')}
                aria-label={t('keyUsage.placeholder')}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <UiButton
              type="button"
              variant="outline"
              size="icon"
              aria-label={keyVisible ? 'Hide API key' : 'Show API key'}
              onClick={() => setKeyVisible((v) => !v)}
            >
              {keyVisible ? <EyeOff size={16} /> : <Eye size={16} />}
            </UiButton>
            <UiButton type="submit" variant="primary" loading={mutation.isPending}>
              {mutation.isPending ? t('keyUsage.querying') : t('keyUsage.query')}
            </UiButton>
          </div>

          <p className="react-muted-note">{t('keyUsage.privacyNote')}</p>

          <div className="react-toolbar">
            <UiSegmentedControl
              size="sm"
              label={t('keyUsage.dateRange')}
              options={rangeOptions}
              value={range}
              onValueChange={(val) => {
                const next = val as RangeKey
                setRange(next)
                if (next !== 'custom' && mutation.data) runQuery(next, days)
              }}
            />

            {range === 'custom' ? (
              <>
                <UiDateRangePicker
                  label={t('keyUsage.dateRange')}
                  mode="popover"
                  start={customStart}
                  end={customEnd}
                  onStartChange={setCustomStart}
                  onEndChange={setCustomEnd}
                />
                <UiButton type="button" variant="outline" size="sm" onClick={() => runQuery('custom', days)}>
                  {t('keyUsage.apply')}
                </UiButton>
              </>
            ) : null}

            <div style={{ marginLeft: 'auto' }}>
              <UiSegmentedControl
                size="sm"
                label={t('keyUsage.dailyDetail')}
                options={dayOptions}
                value={days}
                onValueChange={(val) => {
                  const next = Number(val) as 7 | 30 | 90
                  setDays(next)
                  if (mutation.data) runQuery(range, next)
                }}
              />
            </div>
          </div>
        </form>
      </UiPanel>

      {notice ? <UiAlert tone="warning" compact title={notice} live /> : null}
      {mutation.isPending ? <LoadingView variant="card" /> : null}
      {mutation.isError ? (
        <UiAlert
          tone="danger"
          live
          title={t('keyUsage.queryFailed')}
          description={
            mutation.error instanceof Error || typeof mutation.error === 'object'
              ? ((mutation.error as { message?: string })?.message ?? t('keyUsage.queryFailedRetry'))
              : t('keyUsage.queryFailedRetry')
          }
        />
      ) : null}
      {mutation.data && !mutation.isPending ? <Results data={mutation.data} /> : null}
    </section>
  )
}
