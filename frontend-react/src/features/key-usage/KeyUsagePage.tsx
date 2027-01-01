/**
 * /key-usage — 1:1 visual & interactive port of Vue frontend/src/views/KeyUsageView.vue.
 * Uses CraftUI UiCraftCard + UiKineticRing + UiRollingNumber + UiAppearancePicker + UiLocaleSwitcher.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  DollarSign,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Search,
  Shield,
} from 'lucide-react'
import {
  UiAlert,
  UiLocaleSwitcher,
  UiSegmentedControl,
  useToast,
  type LocaleOption,
  type UiLocale,
} from '@ai-design-system/react/primitives'
import { UiKineticRing } from '@ai-design-system/react/charts'
import { UiCraftCard, UiRollingNumber } from '@ai-design-system/react/kinetic'
import { PlaneLink } from '@/app/PlaneLink'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAppearance } from '@/components/PearlAppearance'
import { PearlDateRangePicker } from '@/components/PearlDatePicker'
import { cleanApiKeyInput, keyUsageDomain, type KeyUsageQuery } from '@/api/domains/keyUsage'
import type { KeyUsageResponse } from '@/api/contracts/keyUsage'
import { setLocale } from '@/i18n'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'
import { browserTimezone, fmtNum, formatDateLocalInput } from '@/lib/format'
import { sanitizeUrl } from '@/lib/url'

type RangeKey = 'today' | '7d' | '30d' | 'custom'

const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { code: 'zh-CN', label: 'Chinese', nativeLabel: '中文', shortLabel: '中', dir: 'ltr' },
  { code: 'en-US', label: 'English', nativeLabel: 'English', shortLabel: 'EN', dir: 'ltr' },
]

const RING_TONES = ['accent', 'success', 'teal', 'amber'] as const

interface RingItem {
  title: string
  pct: number
  amount: string
  isBalance?: boolean
  iconType: 'clock' | 'calendar' | 'dollar'
  resetAt?: string | null
}

function formatUsd2(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0) return '-'
  return `$${Number(value).toFixed(2)}`
}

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
      : formatDateLocalInput(new Date(now.getTime() - (range === '7d' ? 6 : 29) * 86_400_000))
  return { startDate: start, endDate: end, days, timezone: browserTimezone() }
}

function formatDateLong(iso: string | null | undefined, locale: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return '-'
  return d.toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function formatResetTime(resetAt: string | null | undefined, nowMs: number, resetNowText: string): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - nowMs
  if (!Number.isFinite(diff)) return ''
  if (diff <= 0) return resetNowText
  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  const mins = Math.floor((diff % 3_600_000) / 60_000)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

function usageToneClass(pct: number): string {
  if (pct > 90) return 'is-danger'
  if (pct > 70) return 'is-warning'
  return 'is-success'
}

function defaultLast7Days(): { start: string; end: string } {
  const now = new Date()
  const end = formatDateLocalInput(now)
  const start = formatDateLocalInput(new Date(now.getTime() - 6 * 86_400_000))
  return { start, end }
}

export function KeyUsagePage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const uiLocale: UiLocale = locale === 'zh' ? 'zh-CN' : 'en-US'
  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const docUrl = useAppStore((s) => s.docUrl)
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled)

  const [apiKey, setApiKey] = useState('')
  const [keyVisible, setKeyVisible] = useState(false)
  const [range, setRange] = useState<RangeKey>('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [days, setDays] = useState<7 | 30 | 90>(30)
  const [notice, setNotice] = useState<string | null>(null)
  const [lastData, setLastData] = useState<KeyUsageResponse | undefined>(undefined)
  const lastQueriedKeyRef = useRef<string>('')
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const mutation = useMutation({
    mutationFn: (input: { key: string; query: KeyUsageQuery }) =>
      keyUsageDomain.getKeyUsage(input.key, input.query),
    onSuccess: (res, variables) => {
      lastQueriedKeyRef.current = variables.key
      setLastData(res)
    },
    onError: (_err, variables) => {
      if (lastQueriedKeyRef.current !== variables.key) {
        setLastData(undefined)
      }
    },
  })

  const runQuery = (
    nextRange: RangeKey,
    nextDays: 7 | 30 | 90,
    startOverride?: string,
    endOverride?: string,
  ) => {
    const key = cleanApiKeyInput(apiKey)
    if (!key) {
      setNotice(t('keyUsage.enterApiKey'))
      return
    }
    const effStart = startOverride ?? customStart
    const effEnd = endOverride ?? customEnd
    if (nextRange === 'custom') {
      if (!effStart || !effEnd) {
        const msg = isZh ? '请选择完整的开始与结束日期' : 'Please select both start and end dates'
        setNotice(msg)
        toast.notify({ tone: 'warning', title: msg })
        return
      }
      if (effStart > effEnd) {
        const msg = isZh ? '开始日期不能晚于结束日期' : 'Start date must be on or before end date'
        setNotice(msg)
        toast.notify({ tone: 'warning', title: msg })
        return
      }
    }
    if (key !== apiKey) setApiKey(key)
    setNotice(null)
    mutation.mutate({ key, query: buildQuery(nextRange, effStart, effEnd, nextDays) })
  }

  const data: KeyUsageResponse | undefined = mutation.data ?? lastData
  const safeLogo = sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })
  const safeDocUrl = sanitizeUrl(docUrl || '', { allowRelative: true })

  const statusInfo = useMemo(() => {
    if (!data) return null
    if (data.mode === 'quota_limited') {
      const isValid = data.isValid !== false
      const statusMap: Record<string, string> = isZh
        ? {
            active: '正常',
            quota_exhausted: '额度已用尽',
            expired: '已过期',
          }
        : {
            active: 'Active',
            quota_exhausted: 'Quota Exhausted',
            expired: 'Expired',
          }
      return {
        label: t('keyUsage.quotaMode'),
        statusText: statusMap[data.status || ''] || data.status || (isZh ? '未知' : 'Unknown'),
        isActive: isValid && data.status === 'active',
      }
    }
    return {
      label: data.planName || t('keyUsage.walletBalance'),
      statusText: isZh ? '正常' : 'Active',
      isActive: true,
    }
  }, [data, isZh, t])

  const ringItems = useMemo<RingItem[]>(() => {
    if (!data) return []
    const items: RingItem[] = []
    if (data.mode === 'quota_limited') {
      if (data.quota) {
        const pct =
          data.quota.limit > 0
            ? Math.min(Math.round((data.quota.used / data.quota.limit) * 100), 100)
            : 0
        items.push({
          title: t('keyUsage.totalQuota'),
          pct,
          amount: `${formatUsd2(data.quota.used)} / ${formatUsd2(data.quota.limit)}`,
          iconType: 'dollar',
        })
      }
      if (data.rate_limits) {
        const windowLabels: Record<string, string> = {
          '5h': t('keyUsage.limit5h'),
          '1d': t('keyUsage.limitDaily'),
          '7d': t('keyUsage.limit7d'),
        }
        for (const rl of data.rate_limits) {
          const used = rl.used ?? 0
          const limit = rl.limit ?? 0
          const pct = limit > 0 ? Math.min(Math.round((used / limit) * 100), 100) : 0
          items.push({
            title: windowLabels[rl.window] || rl.window,
            pct,
            amount: `${formatUsd2(used)} / ${formatUsd2(limit)}`,
            iconType: rl.window === '5h' ? 'clock' : 'calendar',
            resetAt: rl.reset_at,
          })
        }
      }
    } else {
      if (data.subscription) {
        const sub = data.subscription
        const limits = [
          { label: t('keyUsage.limitDaily'), usage: sub.daily_usage_usd, limit: sub.daily_limit_usd },
          { label: t('keyUsage.limitWeekly'), usage: sub.weekly_usage_usd, limit: sub.weekly_limit_usd },
          { label: t('keyUsage.limitMonthly'), usage: sub.monthly_usage_usd, limit: sub.monthly_limit_usd },
        ]
        for (const l of limits) {
          if (l.limit != null && l.limit > 0) {
            const pct = Math.min(Math.round((l.usage / l.limit) * 100), 100)
            items.push({
              title: l.label,
              pct,
              amount: `${formatUsd2(l.usage)} / ${formatUsd2(l.limit)}`,
              iconType: 'calendar',
            })
          }
        }
      }
      if (!data.subscription && data.balance != null) {
        items.push({
          title: t('keyUsage.walletBalance'),
          pct: 0,
          amount: formatUsd2(data.balance),
          isBalance: true,
          iconType: 'dollar',
        })
      }
    }
    return items
  }, [data, t])

  const detailRows = useMemo(() => {
    if (!data) return []
    const rows: Array<{
      icon: 'shield' | 'calendar' | 'dollar' | 'check'
      tone: 'accent' | 'success' | 'warning'
      label: string
      value: string
      valueTone: string
    }> = []

    if (data.mode === 'quota_limited') {
      if (data.quota) {
        const remainTone =
          data.quota.remaining <= 0
            ? 'is-danger'
            : data.quota.remaining < data.quota.limit * 0.1
              ? 'is-warning'
              : 'is-success'
        rows.push({
          icon: 'shield',
          tone: 'success',
          label: t('keyUsage.remainingQuota'),
          value: formatUsd2(data.quota.remaining),
          valueTone: remainTone,
        })
      }
      if (data.expires_at) {
        const daysLeft = data.days_until_expiry
        let expiryStr = formatDateLong(data.expires_at, locale)
        if (daysLeft != null) {
          expiryStr +=
            daysLeft > 0
              ? ` ${t('keyUsage.daysLeft', { days: daysLeft })}`
              : daysLeft === 0
                ? ` ${t('keyUsage.todayExpires')}`
                : ''
        }
        rows.push({
          icon: 'calendar',
          tone: 'warning',
          label: t('keyUsage.expiresAt'),
          value: expiryStr,
          valueTone: '',
        })
      }
      for (const rl of data.rate_limits ?? []) {
        const used = rl.used ?? 0
        const limit = rl.limit ?? 0
        const pct = limit > 0 ? (used / limit) * 100 : 0
        const resetStr = formatResetTime(rl.reset_at, nowMs, t('keyUsage.resetNow'))
        const winMap: Record<string, string> = { '5h': '5H', '1d': locale === 'zh' ? '日' : 'D', '7d': '7D' }
        rows.push({
          icon: 'dollar',
          tone: 'accent',
          label: `${t('keyUsage.usedQuota')} (${winMap[rl.window] || rl.window})`,
          value: `${formatUsd2(used)} / ${formatUsd2(limit)}${resetStr ? ` (⟳ ${resetStr})` : ''}`,
          valueTone: usageToneClass(pct),
        })
      }
    } else {
      rows.push({
        icon: 'check',
        tone: 'success',
        label: subscriptionEnabled ? t('keyUsage.subscriptionType') : t('keyUsage.billingType'),
        value: data.planName || t('keyUsage.walletBalance'),
        valueTone: '',
      })
      if (data.subscription) {
        const sub = data.subscription
        if (sub.daily_limit_usd > 0) {
          rows.push({
            icon: 'dollar',
            tone: 'accent',
            label: `${t('keyUsage.usedQuota')} (${locale === 'zh' ? '日' : 'D'})`,
            value: `${formatUsd2(sub.daily_usage_usd)} / ${formatUsd2(sub.daily_limit_usd)}`,
            valueTone: usageToneClass((sub.daily_usage_usd / sub.daily_limit_usd) * 100),
          })
        }
        if (sub.weekly_limit_usd > 0) {
          rows.push({
            icon: 'dollar',
            tone: 'accent',
            label: `${t('keyUsage.usedQuota')} (${locale === 'zh' ? '周' : 'W'})`,
            value: `${formatUsd2(sub.weekly_usage_usd)} / ${formatUsd2(sub.weekly_limit_usd)}`,
            valueTone: usageToneClass((sub.weekly_usage_usd / sub.weekly_limit_usd) * 100),
          })
        }
        if (sub.monthly_limit_usd > 0) {
          rows.push({
            icon: 'dollar',
            tone: 'success',
            label: `${t('keyUsage.usedQuota')} (${locale === 'zh' ? '月' : 'M'})`,
            value: `${formatUsd2(sub.monthly_usage_usd)} / ${formatUsd2(sub.monthly_limit_usd)}`,
            valueTone: usageToneClass((sub.monthly_usage_usd / sub.monthly_limit_usd) * 100),
          })
        }
        if (sub.expires_at) {
          rows.push({
            icon: 'calendar',
            tone: 'warning',
            label: t('keyUsage.subscriptionExpires'),
            value: formatDateLong(sub.expires_at, locale),
            valueTone: '',
          })
        }
      }
      const remainTone =
        data.remaining != null
          ? data.remaining <= 0
            ? 'is-danger'
            : data.remaining < 10
              ? 'is-warning'
              : 'is-success'
          : ''
      rows.push({
        icon: 'shield',
        tone: 'success',
        label: t('keyUsage.remainingQuota'),
        value: data.remaining != null ? formatUsd2(data.remaining) : '-',
        valueTone: remainTone,
      })
    }
    return rows
  }, [data, locale, nowMs, subscriptionEnabled, t])

  const usageStats = useMemo(() => {
    const usage = data?.usage
    if (!usage) return []
    const today = usage.today ?? {}
    const total = usage.total ?? {}
    return [
      { label: t('keyUsage.todayRequests'), value: fmtNum(today.requests) },
      { label: t('keyUsage.todayInputTokens'), value: fmtNum(today.input_tokens) },
      { label: t('keyUsage.todayOutputTokens'), value: fmtNum(today.output_tokens) },
      { label: t('keyUsage.todayTokens'), value: fmtNum(today.total_tokens) },
      { label: t('keyUsage.todayCacheCreation'), value: fmtNum(today.cache_creation_tokens) },
      { label: t('keyUsage.todayCacheRead'), value: fmtNum(today.cache_read_tokens) },
      { label: t('keyUsage.todayCost'), value: formatUsd2(today.actual_cost) },
      { label: t('keyUsage.rpmTpm'), value: `${usage.rpm || 0} / ${usage.tpm || 0}` },
      { label: t('keyUsage.totalRequests'), value: fmtNum(total.requests) },
      { label: t('keyUsage.totalInputTokens'), value: fmtNum(total.input_tokens) },
      { label: t('keyUsage.totalOutputTokens'), value: fmtNum(total.output_tokens) },
      { label: t('keyUsage.totalTokensLabel'), value: fmtNum(total.total_tokens) },
      { label: t('keyUsage.totalCacheCreation'), value: fmtNum(total.cache_creation_tokens) },
      { label: t('keyUsage.totalCacheRead'), value: fmtNum(total.cache_read_tokens) },
      { label: t('keyUsage.totalCost'), value: formatUsd2(total.actual_cost) },
      {
        label: t('keyUsage.avgDuration'),
        value: usage.average_duration_ms ? `${Math.round(usage.average_duration_ms)} ms` : '-',
      },
    ]
  }, [data, t])

  const dateRanges: Array<{ key: RangeKey; label: string }> = [
    { key: 'today', label: t('keyUsage.dateRangeToday') },
    { key: '7d', label: t('keyUsage.dateRange7d') },
    { key: '30d', label: t('keyUsage.dateRange30d') },
    { key: 'custom', label: t('keyUsage.dateRangeCustom') },
  ]

  const dailyUsageOptions: Array<{ value: 7 | 30 | 90; label: string }> = [
    { value: 7, label: t('keyUsage.dateRange7d') },
    { value: 30, label: t('keyUsage.dateRange30d') },
    { value: 90, label: t('keyUsage.dateRange90d') },
  ]

  return (
    <div className="public-composition pearl-key-lookup">
      <header className="ku-header">
        <nav className="ku-nav">
          <PlaneLink to="/" className="ku-brand">
            <div className="ku-brand-logo">
              <img src={safeLogo || '/logo.svg'} alt="Logo" />
            </div>
            <span className="ku-brand-name">{siteName}</span>
          </PlaneLink>
          <div className="ku-nav-tools">
            <PearlAppearance hideWorkspaceLayout />
            <UiLocaleSwitcher
              value={uiLocale}
              locales={LOCALE_OPTIONS}
              variant="pill"
              onValueChange={(next) => setLocale(next === 'zh-CN' ? 'zh' : 'en')}
            />
            {safeDocUrl ? (
              <a
                href={safeDocUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ku-doc-icon-link"
                aria-label={t('home.viewDocs')}
                title={t('home.viewDocs')}
              >
                <BookOpen size={18} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </nav>
      </header>

      <main className="ku-main public-main">
        <div className="pearl-lookup-heading">
          <h1>{t('keyUsage.title')}</h1>
          <p>{t('keyUsage.subtitle')}</p>
        </div>

        <form
          className="pearl-lookup-input"
          onSubmit={(e) => {
            e.preventDefault()
            runQuery(range, days)
          }}
        >
          <div className="ku-input-row">
            <div className="ku-input-field">
              <span className="ku-input-icon-left">
                <Lock size={18} />
              </span>
              <input
                type={keyVisible ? 'text' : 'password'}
                value={apiKey}
                placeholder={t('keyUsage.placeholder')}
                aria-label={t('keyUsage.placeholder')}
                autoComplete="off"
                spellCheck={false}
                className="ku-input-ring"
                onChange={(e) => setApiKey(e.target.value)}
              />
              <button
                type="button"
                className="ku-input-eye"
                aria-label={
                  keyVisible
                    ? isZh
                      ? '隐藏 API Key'
                      : 'Hide API key'
                    : isZh
                      ? '显示 API Key'
                      : 'Show API key'
                }
                onClick={() => setKeyVisible((v) => !v)}
              >
                {keyVisible ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="btn btn-primary ku-submit-btn"
            >
              {mutation.isPending ? (
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Search size={16} aria-hidden="true" />
              )}
              {mutation.isPending ? t('keyUsage.querying') : t('keyUsage.query')}
            </button>
          </div>

          <p className="ku-privacy-note">{t('keyUsage.privacyNote')}</p>

          {data ? (
            <div className="ku-date-bar">
              <span className="ku-date-label">{t('keyUsage.dateRange')}</span>
              <UiSegmentedControl
                size="sm"
                value={range}
                label={t('keyUsage.dateRange')}
                options={dateRanges.map((item) => ({ value: item.key, label: item.label }))}
                onValueChange={(v) => {
                  const next = String(v) as typeof range
                  setRange(next)
                  if (next === 'custom') {
                    if (!customStart || !customEnd) {
                      const def = defaultLast7Days()
                      setCustomStart(def.start)
                      setCustomEnd(def.end)
                    }
                  } else {
                    runQuery(next, days)
                  }
                }}
              />
              {range === 'custom' ? (
                <div className="ku-custom-dates">
                  <PearlDateRangePicker
                    size="sm"
                    startDate={customStart}
                    endDate={customEnd}
                    ariaLabel={t('keyUsage.dateRange')}
                    onChange={(nextStart, nextEnd) => {
                      setCustomStart(nextStart)
                      setCustomEnd(nextEnd)
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={mutation.isPending}
                    onClick={() => runQuery('custom', days)}
                  >
                    {t('keyUsage.apply')}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </form>

        {notice ? (
          <div style={{ maxWidth: '44rem', margin: '0 auto 20px' }}>
            <UiAlert tone="warning" compact title={notice} live />
          </div>
        ) : null}

        {mutation.isError ? (
          <div style={{ maxWidth: '44rem', margin: '0 auto 20px' }}>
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
          </div>
        ) : null}

        {mutation.isPending && !data ? (
          <div className="ku-results-stack" role="status">
            <div className="ku-skeleton-grid">
              {[0, 1].map((i) => (
                <div key={i} className="ku-skeleton-card">
                  <div className="ku-skeleton-bar" style={{ width: 96, height: 18, marginBottom: 24 }} />
                  <div
                    className="ku-skeleton-bar"
                    style={{ width: 172, height: 172, borderRadius: '50%', margin: '0 auto' }}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : data ? (
          <div
            className={`ku-results-stack${mutation.isPending ? ' is-refreshing' : ''}`}
            aria-busy={mutation.isPending}
          >
            {statusInfo ? (
              <div className="ku-status-wrap">
                <div className="ku-status-pill">
                  <span
                    className={`ku-status-dot ${statusInfo.isActive ? 'is-active' : 'is-inactive'}`}
                  />
                  <span style={{ fontWeight: 550 }}>{statusInfo.label}</span>
                  <span style={{ color: 'var(--muted)' }}>|</span>
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{statusInfo.statusText}</span>
                  {mutation.isPending ? (
                    <span className="ku-refreshing-pill" role="status">
                      <LoaderCircle size={12} className="animate-spin" aria-hidden="true" />
                      {t('common.refreshing')}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {ringItems.length > 0 ? (
              <div
                className={`ku-ring-grid cols-${
                  ringItems.length === 1 ? 1 : ringItems.length === 2 ? 2 : 3
                }`}
              >
                {ringItems.map((ring, idx) => {
                  const tone =
                    ring.pct >= 90
                      ? ('danger' as const)
                      : ring.pct >= 75
                        ? ('warning' as const)
                        : RING_TONES[idx % RING_TONES.length]
                  const slices = ring.isBalance
                    ? [{ id: 'balance', label: ring.title, value: 100, tone: 'success' as const }]
                    : [
                        { id: 'used', label: t('keyUsage.used'), value: ring.pct, tone },
                        {
                          id: 'remaining',
                          label: t('keyUsage.remainingQuota'),
                          value: Math.max(0, 100 - ring.pct),
                          color: 'var(--surface-soft)',
                        },
                      ]
                  const resetStr = formatResetTime(ring.resetAt, nowMs, t('keyUsage.resetNow'))
                  return (
                    <UiCraftCard key={ring.title} surface="porcelain" feel="fluid">
                      <div className="ku-ring-card-inner">
                        <div className="ku-ring-head">
                          <h3>{ring.title}</h3>
                          <div className="ku-ring-head-right">
                            {!ring.isBalance ? (
                              <span className="ku-ring-pct-pill">{ring.pct}%</span>
                            ) : null}
                            {ring.iconType === 'clock' ? (
                              <Clock size={16} />
                            ) : ring.iconType === 'calendar' ? (
                              <Calendar size={16} />
                            ) : (
                              <DollarSign size={16} />
                            )}
                          </div>
                        </div>
                        <div className="key-usage-ring-stage">
                          <UiKineticRing
                            slices={slices}
                            centerLabel={
                              ring.isBalance ? t('keyUsage.walletBalance') : t('keyUsage.used')
                            }
                            centerValue={ring.isBalance ? ring.amount : `${ring.pct}%`}
                            centerSub={ring.isBalance ? '' : ring.amount}
                            formatValue={(v) => `${Math.round(v)}%`}
                            feel="fluid"
                          />
                          <div className="ku-ring-meta">
                            <span className="ku-ring-amount">
                              <UiRollingNumber value={ring.amount} />
                            </span>
                            {resetStr ? <p className="ku-ring-reset">⟳ {resetStr}</p> : null}
                          </div>
                        </div>
                      </div>
                    </UiCraftCard>
                  )
                })}
              </div>
            ) : null}

            {detailRows.length > 0 ? (
              <section className="ku-card">
                <div className="ku-card-header">
                  <h3>{t('keyUsage.detailInfo')}</h3>
                </div>
                <div>
                  {detailRows.map((row, i) => (
                    <div key={i} className="ku-detail-row">
                      <div className="ku-detail-left">
                        <span
                          className={`ku-detail-icon${
                            row.tone === 'success'
                              ? ' is-success'
                              : row.tone === 'warning'
                                ? ' is-warning'
                                : ''
                          }`}
                        >
                          {row.icon === 'shield' ? (
                            <Shield size={16} />
                          ) : row.icon === 'calendar' ? (
                            <Calendar size={16} />
                          ) : row.icon === 'check' ? (
                            <Check size={16} />
                          ) : (
                            <DollarSign size={16} />
                          )}
                        </span>
                        <span>{row.label}</span>
                      </div>
                      <span className={`ku-detail-val ${row.valueTone}`}>{row.value}</span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {usageStats.length > 0 ? (
              <section className="ku-card">
                <div className="ku-card-header">
                  <h3>{t('keyUsage.tokenStats')}</h3>
                </div>
                <div className="ku-stats-grid">
                  {usageStats.map((cell) => (
                    <div key={cell.label} className="ku-stat-cell">
                      <div className="ku-stat-cell-label">{cell.label}</div>
                      <div className="ku-stat-cell-value">{cell.value}</div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {Array.isArray(data.daily_usage) ? (
              <section className="ku-card">
                <div className="ku-card-header">
                  <h3>{t('keyUsage.dailyDetail')}</h3>
                  <UiSegmentedControl
                    size="sm"
                    value={days}
                    label={t('keyUsage.dailyDetail')}
                    options={dailyUsageOptions.map((opt) => ({ value: opt.value, label: opt.label }))}
                    onValueChange={(v) => {
                      const next = Number(v) as 7 | 30 | 90
                      if (days === next) return
                      setDays(next)
                      runQuery(range, next)
                    }}
                  />
                </div>
                {data.daily_usage.length > 0 ? (
                  <div className="ku-table-wrap">
                    <table className="ku-table">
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
                            <td className="strong">{row.date}</td>
                            <td className="num">{fmtNum(row.requests)}</td>
                            <td className="num">{fmtNum(row.input_tokens)}</td>
                            <td className="num">{fmtNum(row.output_tokens)}</td>
                            <td className="num">{fmtNum(row.cache_read_tokens)}</td>
                            <td className="num">
                              {fmtNum(
                                (row.cache_write_tokens as number | undefined) ??
                                  row.cache_creation_tokens,
                              )}
                            </td>
                            <td className="num strong">
                              {formatUsd2(
                                row.actual_cost ?? (row.cost as number | undefined),
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="ku-empty-row">{t('keyUsage.noDailyUsage')}</div>
                )}
              </section>
            ) : null}

            {data.model_stats?.length ? (
              <section className="ku-card">
                <div className="ku-card-header">
                  <h3>{t('keyUsage.modelStats')}</h3>
                </div>
                <div className="ku-table-wrap">
                  <table className="ku-table">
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
                      {data.model_stats.map((m, idx) => (
                        <tr key={m.model || idx}>
                          <td className="strong">
                            <div className="ku-model-cell">
                              <span>{m.model || '-'}</span>
                              {m.model ? (
                                <CopyActionButton
                                  text={m.model}
                                  iconOnly
                                  iconSize={12}
                                  className="ku-model-copy-btn"
                                  ariaLabel={
                                    isZh ? `复制模型名 ${m.model}` : `Copy model ${m.model}`
                                  }
                                  title={isZh ? `复制 ${m.model}` : `Copy ${m.model}`}
                                  toastMessage={
                                    isZh ? `已复制模型名：${m.model}` : `Copied ${m.model}`
                                  }
                                />
                              ) : null}
                            </div>
                          </td>
                          <td className="num">{fmtNum(m.requests)}</td>
                          <td className="num">{fmtNum(m.input_tokens)}</td>
                          <td className="num">{fmtNum(m.output_tokens)}</td>
                          <td className="num">{fmtNum(m.cache_creation_tokens)}</td>
                          <td className="num">{fmtNum(m.cache_read_tokens)}</td>
                          <td className="num">{fmtNum(m.total_tokens)}</td>
                          <td className="num strong">
                            {formatUsd2(m.actual_cost ?? (m.cost as number | undefined))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </main>

      <footer className="ku-footer">
        <div className="ku-footer-inner">
          <span>
            © {new Date().getFullYear()} {siteName}. {t('home.footer.allRightsReserved')}
          </span>
          {safeDocUrl ? (
            <a href={safeDocUrl} target="_blank" rel="noopener noreferrer">
              {t('home.docs')}
            </a>
          ) : null}
        </div>
      </footer>
    </div>
  )
}
