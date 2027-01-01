/**
 * /usage — 1:1 visual & interactive port of Vue
 * frontend/src/views/user/UsageView.vue + PearlUsageMetrics + PearlUsageCharts + PearlUsageTable.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDown,
  BarChart3,
  ChevronRight,
  Download,
  Layers,
  Minus,
  RefreshCw,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react'
import {
  UiDrawer,
  UiSegmentedControl,
  UiSkeleton,
  useToast,
} from '@ai-design-system/react/primitives'
import { UiKineticRing } from '@ai-design-system/react/charts'
import { CopyActionButton } from '@/components/CopyActionButton'
import { readSavedPageSize, readStorageJson, savePageSize, writeStorageJson } from '@/lib/persistence'
import { UsageTrendCanvas, type TrendChartVariant } from './UsageTrendCanvas'
import {
  PearlUsageTable,
  UsageColumnSettingsMenu,
  UsageIpGeoToolbar,
  USAGE_ALWAYS_VISIBLE_COLUMNS,
  USAGE_DEFAULT_HIDDEN_COLUMNS,
  getAllUsageColumns,
  loadSavedHiddenUsageColumns,
  saveHiddenUsageColumns,
  type UsageColumnKey,
} from './PearlUsageTable'
import {
  formatReasoningEffort,
  getBillingModeLabel,
  getDisplayBillingMode,
  getRequestTypeExportText,
} from './usageHelpers'
import { PearlWorkspaceShell, useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { PearlPagination } from '@/components/PearlPagination'
import { PearlSelect } from '@/components/PearlSelect'
import { PearlDateRangePicker } from '@/components/PearlDatePicker'
import { channelsDomain } from '@/api/domains/channels'
import { usageDomain } from '@/api/domains/usage'
import type {
  UsageLog,
  UsageQueryParams,
  UserErrorRequest,
} from '@/api/contracts/usage'
import { useAppStore } from '@/stores/app'
import { formatDateLocalInput } from '@/lib/format'

type DatePreset = '24h' | 'today' | '7d' | '30d' | 'custom'
type DistributionKind = 'model' | 'group' | 'endpoint'
type DistributionMetric = 'actual_cost' | 'tokens'

const DIST_TONES = ['accent', 'teal', 'amber', 'success', 'slate'] as const

const ERROR_CATEGORIES = [
  'auth',
  'rate_limit',
  'quota',
  'invalid_request',
  'service_unavailable',
  'upstream',
  'internal',
  'cyber',
] as const

const ERROR_STATUS_CODES = [400, 401, 403, 404, 429, 500, 502, 503, 504] as const

function compactNum(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—'
  if (Math.abs(val) >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`
  return Math.round(val).toLocaleString()
}

function money4(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—'
  if (val >= 100) return `$${val.toFixed(2)}`
  return `$${val.toFixed(4)}`
}

function compactMoney(val: number): string {
  if (!Number.isFinite(val)) return '—'
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`
  if (val >= 1_000) return `$${(val / 1_000).toFixed(2)}K`
  if (val >= 1) return `$${val.toFixed(2)}`
  return `$${val.toFixed(4)}`
}

function computePresetRange(preset: DatePreset, customStart: string, customEnd: string) {
  const now = new Date()
  if (preset === '24h') {
    const startDt = new Date(now.getTime() - 24 * 3_600_000)
    return {
      startDate: formatDateLocalInput(startDt),
      endDate: formatDateLocalInput(now),
      startTime: startDt.toISOString(),
      endTime: now.toISOString(),
      defaultGranularity: 'hour' as const,
    }
  }
  const end = formatDateLocalInput(now)
  if (preset === 'today') {
    return {
      startDate: end,
      endDate: end,
      startTime: undefined,
      endTime: undefined,
      defaultGranularity: 'hour' as const,
    }
  }
  if (preset === '7d' || preset === '30d') {
    const days = preset === '7d' ? 6 : 29
    const start = formatDateLocalInput(new Date(now.getTime() - days * 86_400_000))
    return {
      startDate: start,
      endDate: end,
      startTime: undefined,
      endTime: undefined,
      defaultGranularity: 'day' as const,
    }
  }
  const start = customStart || end
  const finalEnd = customEnd || end
  const spanDays = Math.ceil(
    (new Date(`${finalEnd}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) /
      86_400_000,
  )
  return {
    startDate: start,
    endDate: finalEnd,
    startTime: undefined,
    endTime: undefined,
    defaultGranularity: spanDays <= 1 ? ('hour' as const) : ('day' as const),
  }
}

function computePreviousRange(
  preset: DatePreset,
  range: ReturnType<typeof computePresetRange>,
  isZh: boolean,
): {
  startDate: string
  endDate: string
  startTime?: string
  endTime?: string
  compareLabel: string
} {
  if (preset === '24h' && range.startTime && range.endTime) {
    const startMs = new Date(range.startTime).getTime()
    const prevStart = new Date(startMs - 24 * 3_600_000)
    const prevEnd = new Date(startMs)
    return {
      startDate: formatDateLocalInput(prevStart),
      endDate: formatDateLocalInput(prevEnd),
      startTime: prevStart.toISOString(),
      endTime: prevEnd.toISOString(),
      compareLabel: isZh ? '较前24h' : 'vs prev 24h',
    }
  }
  const startDt = new Date(`${range.startDate}T00:00:00`)
  const endDt = new Date(`${range.endDate}T00:00:00`)
  const spanDays = Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1)
  const prevEndDt = new Date(startDt.getTime() - 86_400_000)
  const prevStartDt = new Date(prevEndDt.getTime() - (spanDays - 1) * 86_400_000)
  const compareLabel =
    preset === 'today'
      ? isZh
        ? '较昨日'
        : 'vs yesterday'
      : preset === '7d'
        ? isZh
          ? '较前7日'
          : 'vs prev 7d'
        : preset === '30d'
          ? isZh
            ? '较前30日'
            : 'vs prev 30d'
          : isZh
            ? `较前${spanDays}日`
            : `vs prev ${spanDays}d`
  return {
    startDate: formatDateLocalInput(prevStartDt),
    endDate: formatDateLocalInput(prevEndDt),
    compareLabel,
  }
}

function MetricDeltaBadge({
  current,
  previous,
  compareLabel,
  prevFormatted,
  invertGood = false,
}: {
  current: number | null | undefined
  previous: number | null | undefined
  compareLabel: string
  prevFormatted?: string
  invertGood?: boolean
}) {
  if (
    current == null ||
    previous == null ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    (current === 0 && previous === 0)
  ) {
    return null
  }
  const isNew = previous === 0 && current > 0
  const pct = isNew ? 100 : ((current - previous) / Math.abs(previous)) * 100
  if (!Number.isFinite(pct)) return null
  const flat = Math.abs(pct) < 0.05
  const up = pct > 0
  const toneClass = flat
    ? 'is-flat'
    : invertGood
      ? up
        ? 'is-bad'
        : 'is-good'
      : up
        ? 'is-up'
        : 'is-down'
  const text = isNew
    ? 'NEW'
    : flat
      ? '0.0%'
      : `${up ? '+' : ''}${Math.abs(pct) >= 1000 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`}`

  return (
    <span
      className={`metric-delta ${toneClass}`}
      title={prevFormatted ? `${compareLabel}: ${prevFormatted}` : compareLabel}
    >
      {flat ? (
        <Minus size={11} aria-hidden="true" />
      ) : up ? (
        <TrendingUp size={11} aria-hidden="true" />
      ) : (
        <TrendingDown size={11} aria-hidden="true" />
      )}
      <span>{text}</span>
      <em>{compareLabel}</em>
    </span>
  )
}

function escapeCsvCell(value: unknown): string {
  if (value == null) return ''
  const str = String(value)
  const escaped = str.replace(/"/g, '""')
  if (str === '-') return str
  if (/^[=+\-@\t\r]/.test(str)) return `"'${escaped}"`
  if (/[,"\n\r]/.test(str)) return `"${escaped}"`
  return str
}

const USAGE_VIEW_PREF_KEY = 'ohlao:pref:usage-view'
const VALID_DATE_PRESETS = new Set<DatePreset>(['24h', 'today', '7d', '30d', 'custom'])

interface UsageViewPref {
  preset: DatePreset
  granularity: 'day' | 'hour'
  chartMode: TrendChartVariant
  distKind: DistributionKind
  distMetric: DistributionMetric
}

const DEFAULT_USAGE_VIEW_PREF: UsageViewPref = {
  preset: '24h',
  granularity: 'hour',
  chartMode: 'stacked',
  distKind: 'model',
  distMetric: 'actual_cost',
}

function isUsageViewPref(raw: unknown): raw is UsageViewPref {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return (
    VALID_DATE_PRESETS.has(obj.preset as DatePreset) &&
    (obj.granularity === 'day' || obj.granularity === 'hour') &&
    (obj.chartMode === 'stacked' || obj.chartMode === 'combo') &&
    (obj.distKind === 'model' || obj.distKind === 'group' || obj.distKind === 'endpoint') &&
    (obj.distMetric === 'actual_cost' || obj.distMetric === 'tokens')
  )
}

export function UsagePage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled)
  const recordsRef = useRef<HTMLDivElement | null>(null)

  const savedViewPref = useMemo(
    () => readStorageJson('local', USAGE_VIEW_PREF_KEY, DEFAULT_USAGE_VIEW_PREF, isUsageViewPref),
    [],
  )
  const urlPreset = searchParams.get('preset') as DatePreset | null
  const initialPreset =
    urlPreset && VALID_DATE_PRESETS.has(urlPreset)
      ? urlPreset
      : savedViewPref.preset === 'custom'
        ? '24h'
        : savedViewPref.preset

  const [preset, setPreset] = useState<DatePreset>(initialPreset)
  const [customStart, setCustomStart] = useState(() => formatDateLocalInput(new Date()))
  const [customEnd, setCustomEnd] = useState(() => formatDateLocalInput(new Date()))
  const [granularity, setGranularity] = useState<'day' | 'hour'>(() =>
    urlPreset
      ? urlPreset === '24h' || urlPreset === 'today'
        ? 'hour'
        : 'day'
      : savedViewPref.granularity,
  )

  const [activeTab, setActiveTab] = useState<'usage' | 'errors'>(() =>
    searchParams.get('tab') === 'errors' ? 'errors' : 'usage',
  )
  const [trendKind, setTrendKind] = useState<'charge' | 'tokens'>('charge')
  const [chartMode, setChartMode] = useState<TrendChartVariant>(savedViewPref.chartMode)
  const [distKind, setDistKind] = useState<DistributionKind>(savedViewPref.distKind)
  const [distMetric, setDistMetric] = useState<DistributionMetric>(savedViewPref.distMetric)

  const [requestIdInput, setRequestIdInput] = useState(() => searchParams.get('request_id') || '')
  const [requestIdFilter, setRequestIdFilter] = useState(() => searchParams.get('request_id') || '')
  const [apiKeyId, setApiKeyId] = useState<number | null>(() => {
    const raw = Number(searchParams.get('key_id'))
    return Number.isInteger(raw) && raw > 0 ? raw : null
  })
  const [modelFilter, setModelFilter] = useState(() => searchParams.get('model') || '')
  const [groupId, setGroupId] = useState<number | null>(() => {
    const raw = Number(searchParams.get('group_id'))
    return Number.isInteger(raw) && raw > 0 ? raw : null
  })
  const [requestType, setRequestType] = useState('')
  const [compactionOnly, setCompactionOnly] = useState<boolean | null>(null)
  const [billingType, setBillingType] = useState<number | null>(null)
  const [billingMode, setBillingMode] = useState('')
  const [showMoreFilters, setShowMoreFilters] = useState(false)

  useEffect(() => {
    writeStorageJson<UsageViewPref>('local', USAGE_VIEW_PREF_KEY, {
      preset,
      granularity,
      chartMode,
      distKind,
      distMetric,
    })
  }, [chartMode, distKind, distMetric, granularity, preset])

  useEffect(() => {
    const next = new URLSearchParams(searchParams)
    if (activeTab === 'errors') next.set('tab', 'errors')
    else next.delete('tab')
    if (preset && preset !== '24h') next.set('preset', preset)
    else next.delete('preset')
    if (modelFilter) next.set('model', modelFilter)
    else next.delete('model')
    if (apiKeyId !== null) next.set('key_id', String(apiKeyId))
    else next.delete('key_id')
    if (groupId !== null) next.set('group_id', String(groupId))
    else next.delete('group_id')
    if (requestIdFilter.trim()) next.set('request_id', requestIdFilter.trim())
    else next.delete('request_id')
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [activeTab, apiKeyId, groupId, modelFilter, preset, requestIdFilter, searchParams, setSearchParams])

  useEffect(() => {
    const trimmed = requestIdInput.trim()
    if (trimmed === requestIdFilter) return
    const timer = window.setTimeout(() => {
      setRequestIdFilter(trimmed)
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [requestIdFilter, requestIdInput])

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(() => readSavedPageSize(20))
  const [sortBy, setSortBy] = useState('created_at')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [exporting, setExporting] = useState(false)

  const [errPage, setErrPage] = useState(1)
  const [errPageSize, setErrPageSize] = useState(() => readSavedPageSize(20))
  const [errCategory, setErrCategory] = useState('')
  const [errStatusCode, setErrStatusCode] = useState<number | null>(null)
  const [errModelInput, setErrModelInput] = useState('')
  const [errModel, setErrModel] = useState('')
  const [selectedError, setSelectedError] = useState<UserErrorRequest | null>(null)

  useEffect(() => {
    const trimmed = errModelInput.trim()
    if (trimmed === errModel) return
    const timer = window.setTimeout(() => {
      setErrModel(trimmed)
      setErrPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [errModel, errModelInput])

  const [hiddenColumns, setHiddenColumns] = useState<Set<UsageColumnKey>>(() =>
    loadSavedHiddenUsageColumns(),
  )

  const allUsageColumns = useMemo(() => getAllUsageColumns(t, locale), [locale, t])
  const visibleUsageColumns = useMemo(
    () =>
      allUsageColumns.filter(
        (col) => USAGE_ALWAYS_VISIBLE_COLUMNS.has(col.key) || !hiddenColumns.has(col.key),
      ),
    [allUsageColumns, hiddenColumns],
  )

  const toggleUsageColumn = (key: UsageColumnKey) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      saveHiddenUsageColumns(next)
      return next
    })
  }

  const resetUsageColumns = () => {
    const defaults = new Set<UsageColumnKey>(USAGE_DEFAULT_HIDDEN_COLUMNS)
    setHiddenColumns(defaults)
    saveHiddenUsageColumns(defaults)
  }

  const range = useMemo(
    () => computePresetRange(preset, customStart, customEnd),
    [preset, customStart, customEnd],
  )

  const baseParams = useMemo<UsageQueryParams>(
    () => ({
      start_date: range.startDate,
      end_date: range.endDate,
      start_time: range.startTime,
      end_time: range.endTime,
      api_key_id: apiKeyId,
      request_id: requestIdFilter ? requestIdFilter.replace(/^=/, '') : undefined,
      model: modelFilter || undefined,
      group_id: groupId,
      request_type: requestType || undefined,
      native_compaction_v2: compactionOnly,
      billing_type: billingType,
      billing_mode: billingMode || undefined,
    }),
    [
      range,
      apiKeyId,
      requestIdFilter,
      modelFilter,
      groupId,
      requestType,
      compactionOnly,
      billingType,
      billingMode,
    ],
  )

  const logsQuery = useQuery({
    queryKey: ['user', 'usage', 'logs', baseParams, page, pageSize, sortBy, sortOrder],
    queryFn: ({ signal }) =>
      usageDomain.query(
        { ...baseParams, page, page_size: pageSize, sort_by: sortBy, sort_order: sortOrder },
        signal,
      ),
    retry: false,
  })

  const prevRange = useMemo(
    () => computePreviousRange(preset, range, isZh),
    [preset, range, isZh],
  )

  const prevStatsParams = useMemo<UsageQueryParams>(
    () => ({
      ...baseParams,
      start_date: prevRange.startDate,
      end_date: prevRange.endDate,
      start_time: prevRange.startTime,
      end_time: prevRange.endTime,
    }),
    [baseParams, prevRange],
  )

  const statsQuery = useQuery({
    queryKey: ['user', 'usage', 'stats', baseParams],
    queryFn: ({ signal }) => usageDomain.getStats(baseParams, signal),
    retry: false,
  })

  const prevStatsQuery = useQuery({
    queryKey: ['user', 'usage', 'stats-prev', prevStatsParams],
    queryFn: ({ signal }) => usageDomain.getStats(prevStatsParams, signal),
    staleTime: 60_000,
    retry: false,
  })

  const modelsQuery = useQuery({
    queryKey: ['user', 'usage', 'models', baseParams],
    queryFn: ({ signal }) =>
      usageDomain.getDashboardModels({ ...baseParams, model_source: 'requested' }, signal),
    retry: false,
  })

  const snapshotQuery = useQuery({
    queryKey: ['user', 'usage', 'snapshot', baseParams, granularity],
    queryFn: ({ signal }) =>
      usageDomain.getDashboardSnapshotV2(
        {
          ...baseParams,
          granularity,
          include_trend: true,
          include_model_stats: false,
          include_group_stats: true,
        },
        signal,
      ),
    retry: false,
  })

  const keysQuery = useQuery({
    queryKey: ['user', 'usage', 'api-keys'],
    queryFn: ({ signal }) => usageDomain.listUserApiKeys(signal),
    retry: false,
  })

  const groupsQuery = useQuery({
    queryKey: ['user', 'usage', 'groups'],
    queryFn: ({ signal }) => channelsDomain.getAvailableGroups(signal),
    retry: false,
  })

  const errorsQuery = useQuery({
    queryKey: [
      'user',
      'usage',
      'errors',
      range,
      errPage,
      errPageSize,
      apiKeyId,
      errModel,
      errCategory,
      errStatusCode,
    ],
    queryFn: ({ signal }) =>
      usageDomain.listMyErrorRequests(
        {
          page: errPage,
          page_size: errPageSize,
          start_date: range.startDate,
          end_date: range.endDate,
          start_time: range.startTime,
          end_time: range.endTime,
          api_key_id: apiKeyId,
          model: errModel || undefined,
          category: errCategory || undefined,
          status_code: errStatusCode,
          sort_by: 'created_at',
          sort_order: 'desc',
        },
        signal,
      ),
    enabled: activeTab === 'errors',
    retry: false,
  })

  const errorDetailQuery = useQuery({
    queryKey: ['user', 'usage', 'error-detail', selectedError?.id ?? null],
    queryFn: ({ signal }) => usageDomain.getMyErrorDetail(selectedError!.id, signal),
    enabled: selectedError !== null,
    staleTime: 60_000,
    retry: false,
  })

  const stats = statsQuery.data ?? null
  const prevStats = prevStatsQuery.data ?? null
  const trendData = snapshotQuery.data?.trend ?? []
  const modelStats = modelsQuery.data?.models ?? []
  const groupStats = snapshotQuery.data?.groups ?? []
  const endpointStats = stats?.endpoints ?? []
  const rawLogs = logsQuery.data?.items ?? []

  const matchesRequestIdFilter = (row: UsageLog, rawFilter: string): boolean => {
    const q = rawFilter.trim()
    if (!q) return true
    const exact = q.startsWith('=')
    const needle = (exact ? q.slice(1) : q).trim().toLowerCase()
    if (!needle) return true
    const candidates = [row.request_id, row.client_request_id, row.session_id, row.message_id]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase())
    return exact ? candidates.some((v) => v === needle) : candidates.some((v) => v.includes(needle))
  }

  const logs = useMemo(() => {
    if (!requestIdFilter.trim()) return rawLogs
    return rawLogs.filter((row) => matchesRequestIdFilter(row, requestIdFilter))
  }, [rawLogs, requestIdFilter])
  const serverTotalLogs = logsQuery.data?.total ?? 0
  const totalLogs = serverTotalLogs

  const cacheHitPct = useMemo(() => {
    if (!stats) return null
    const input = stats.total_input_tokens || 0
    const creation = stats.total_cache_creation_tokens || 0
    const read = stats.total_cache_read_tokens || 0
    const denom = input + creation + read
    if (denom <= 0) return null
    return (read / denom) * 100
  }, [stats])

  const distItems = useMemo(() => {
    const raw =
      distKind === 'model'
        ? modelStats.map((m) => ({
            id: m.model,
            label: m.model,
            value: distMetric === 'actual_cost' ? m.actual_cost : m.total_tokens,
            requests: m.requests,
          }))
        : distKind === 'group'
          ? groupStats.map((g) => ({
              id: String(g.group_id),
              label: g.group_name || `#${g.group_id}`,
              value: distMetric === 'actual_cost' ? g.actual_cost : g.total_tokens,
              requests: g.requests,
            }))
          : endpointStats.map((e) => ({
              id: e.endpoint,
              label: e.endpoint,
              value: distMetric === 'actual_cost' ? e.actual_cost : e.total_tokens,
              requests: e.requests,
            }))
    const sorted = [...raw].sort((a, b) => b.value - a.value)
    const sum = sorted.reduce((acc, i) => acc + Math.max(0, i.value), 0)
    return sorted.map((item) => ({
      ...item,
      share: sum > 0 ? Math.max(0, item.value) / sum : 0,
    }))
  }, [distKind, distMetric, endpointStats, groupStats, modelStats])

  const distTotal = useMemo(
    () => distItems.reduce((acc, i) => acc + Math.max(0, i.value), 0),
    [distItems],
  )

  const ringSlices = useMemo(() => {
    const pos = distItems.filter((i) => i.value > 0)
    if (!pos.length) return []
    const top = pos.slice(0, 5)
    const rest = pos.slice(5).reduce((acc, i) => acc + i.value, 0)
    const out: Array<{ id: string; label: string; value: number; tone: (typeof DIST_TONES)[number] }> =
      top.map((item, idx) => ({
        id: item.id,
        label: item.label,
        value: item.value,
        tone: DIST_TONES[idx % DIST_TONES.length],
      }))
    if (rest > 0) {
      out.push({ id: 'other', label: isZh ? '其他' : 'Other', value: rest, tone: 'slate' })
    }
    return out
  }, [distItems, isZh])

  const activeMoreCount = [requestType, compactionOnly, billingType, billingMode].filter(
    (v) => v !== null && v !== '',
  ).length

  const refreshAll = () => {
    void logsQuery.refetch()
    void statsQuery.refetch()
    void prevStatsQuery.refetch()
    void modelsQuery.refetch()
    void snapshotQuery.refetch()
    if (activeTab === 'errors') void errorsQuery.refetch()
  }

  const resetFilters = () => {
    setPreset('24h')
    setGranularity('hour')
    setRequestIdInput('')
    setRequestIdFilter('')
    setApiKeyId(null)
    setModelFilter('')
    setGroupId(null)
    setRequestType('')
    setCompactionOnly(null)
    setBillingType(null)
    setBillingMode('')
    setErrCategory('')
    setErrStatusCode(null)
    setErrModelInput('')
    setErrModel('')
    setPage(1)
    setErrPage(1)
  }

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortBy(field)
      setSortOrder('desc')
    }
    setPage(1)
  }

  const exportCsv = async () => {
    if (serverTotalLogs === 0) {
      toast.notify({ tone: 'warning', title: t('usage.noDataToExport') })
      return
    }
    setExporting(true)
    try {
      const all: UsageLog[] = []
      const pages = Math.ceil(serverTotalLogs / 1000)
      for (let p = 1; p <= pages; p++) {
        const res = await usageDomain.query({
          ...baseParams,
          page: p,
          page_size: 1000,
          sort_by: sortBy,
          sort_order: sortOrder,
        })
        all.push(
          ...(requestIdFilter.trim()
            ? res.items.filter((row) => matchesRequestIdFilter(row, requestIdFilter))
            : res.items),
        )
      }
      if (all.length === 0) {
        toast.notify({ tone: 'warning', title: t('usage.noDataToExport') })
        return
      }
      const headers = [
        'Time',
        'API Key Name',
        'Model',
        'Reasoning Effort',
        'Inbound Endpoint',
        'IP Address',
        'Group',
        'Type',
        'Billing Mode',
        'Input Tokens',
        'Output Tokens',
        'Cache Read Tokens',
        'Cache Creation Tokens',
        'Rate Multiplier',
        'Billed Cost',
        'Original Cost',
        'First Token (ms)',
        'Duration (ms)',
      ]
      const csvRows = [
        headers.map(escapeCsvCell).join(','),
        ...all.map((row) =>
          [
            row.created_at,
            row.api_key?.name || '',
            row.model,
            formatReasoningEffort(row.reasoning_effort),
            row.inbound_endpoint || '',
            row.ip_address || '',
            row.group?.name || '',
            getRequestTypeExportText(row),
            getBillingModeLabel(getDisplayBillingMode(row), t),
            row.input_tokens,
            row.output_tokens,
            row.cache_read_tokens,
            row.cache_creation_tokens,
            row.rate_multiplier ?? 1,
            row.actual_cost.toFixed(8),
            row.total_cost.toFixed(8),
            row.first_token_ms ?? '',
            row.duration_ms ?? '',
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ]
      const blob = new Blob([`\uFEFF${csvRows.join('\n')}`], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `usage_${range.startDate}_${range.endDate}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.notify({ tone: 'success', title: t('usage.exportSuccess') })
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: (err as { message?: string })?.message || t('common.error'),
      })
    } finally {
      setExporting(false)
    }
  }

  const headerActions = (
    <div className="usage-command-actions">
      <button
        type="button"
        className="usage-records-jump"
        onClick={() => recordsRef.current?.scrollIntoView({ behavior: 'smooth' })}
      >
        {t('usage.jumpToRecords')}
        <ArrowDown size={13} />
      </button>
      <div className="usage-preset-bar">
        <PearlSelect
          size="sm"
          value={preset}
          ariaLabel={t('keyUsage.dateRange')}
          options={[
            { value: '24h', label: isZh ? '近 24 小时' : 'Last 24h' },
            { value: 'today', label: t('keyUsage.dateRangeToday') },
            { value: '7d', label: t('keyUsage.dateRange7d') },
            { value: '30d', label: t('keyUsage.dateRange30d') },
            { value: 'custom', label: t('keyUsage.dateRangeCustom') },
          ]}
          onChange={(val) => {
            const next = val as DatePreset
            setPreset(next)
            setGranularity(next === '24h' || next === 'today' ? 'hour' : 'day')
            setPage(1)
          }}
        />
        {preset === 'custom' ? (
          <PearlDateRangePicker
            size="sm"
            startDate={customStart}
            endDate={customEnd}
            align="end"
            ariaLabel={t('keyUsage.dateRange')}
            onChange={(nextStart, nextEnd) => {
              setCustomStart(nextStart)
              setCustomEnd(nextEnd)
              setPage(1)
            }}
          />
        ) : null}
      </div>
      <div className="usage-granularity">
        <UiSegmentedControl
          value={granularity}
          size="sm"
          label={t('admin.dashboard.granularity')}
          options={[
            { value: 'day', label: t('admin.dashboard.day') },
            { value: 'hour', label: t('admin.dashboard.hour') },
          ]}
          onValueChange={(v) => setGranularity(v === 'day' ? 'day' : 'hour')}
        />
      </div>
    </div>
  )

  return (
    <PearlWorkspaceShell>
      <UsageContent
        title={t('usage.title')}
        headerActions={headerActions}
        isZh={isZh}
        t={t}
        stats={stats}
        prevStats={prevStats}
        compareLabel={prevRange.compareLabel}
        statsLoading={statsQuery.isFetching}
        cacheHitPct={cacheHitPct}
        trendKind={trendKind}
        setTrendKind={setTrendKind}
        chartMode={chartMode}
        setChartMode={setChartMode}
        trendData={trendData}
        distKind={distKind}
        setDistKind={setDistKind}
        distMetric={distMetric}
        setDistMetric={setDistMetric}
        distItems={distItems}
        distTotal={distTotal}
        ringSlices={ringSlices}
        recordsRef={recordsRef}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        requestIdInput={requestIdInput}
        setRequestIdInput={setRequestIdInput}
        commitRequestId={(val) => {
          const trimmed = val.trim()
          setRequestIdInput(val)
          setRequestIdFilter(trimmed)
          setPage(1)
        }}
        apiKeyId={apiKeyId}
        setApiKeyId={(v) => {
          setApiKeyId(v)
          setPage(1)
          setErrPage(1)
        }}
        apiKeys={keysQuery.data?.items ?? []}
        modelFilter={modelFilter}
        setModelFilter={(v) => {
          setModelFilter(v)
          setPage(1)
        }}
        modelOptions={modelStats.map((m) => m.model)}
        groupId={groupId}
        setGroupId={(v) => {
          setGroupId(v)
          setPage(1)
        }}
        groups={groupsQuery.data ?? []}
        showMoreFilters={showMoreFilters}
        setShowMoreFilters={setShowMoreFilters}
        activeMoreCount={activeMoreCount}
        requestType={requestType}
        setRequestType={(v) => {
          setRequestType(v)
          setPage(1)
        }}
        compactionOnly={compactionOnly}
        setCompactionOnly={(v) => {
          setCompactionOnly(v)
          setPage(1)
        }}
        subscriptionEnabled={subscriptionEnabled}
        billingType={billingType}
        setBillingType={(v) => {
          setBillingType(v)
          setPage(1)
        }}
        billingMode={billingMode}
        setBillingMode={(v) => {
          setBillingMode(v)
          setPage(1)
        }}
        errCategory={errCategory}
        setErrCategory={(v) => {
          setErrCategory(v)
          setErrPage(1)
        }}
        errStatusCode={errStatusCode}
        setErrStatusCode={(v) => {
          setErrStatusCode(v)
          setErrPage(1)
        }}
        errModelInput={errModelInput}
        setErrModelInput={setErrModelInput}
        commitErrModel={(val) => {
          setErrModelInput(val)
          setErrModel(val.trim())
          setErrPage(1)
        }}
        isRefreshing={
          logsQuery.isFetching ||
          statsQuery.isFetching ||
          snapshotQuery.isFetching ||
          (activeTab === 'errors' && errorsQuery.isFetching)
        }
        refreshAll={refreshAll}
        resetFilters={resetFilters}
        exporting={exporting}
        exportCsv={exportCsv}
        logs={logs}
        logsLoading={logsQuery.isPending}
        logsError={logsQuery.isError}
        totalLogs={totalLogs}
        rawTotalLogs={serverTotalLogs}
        hasClientSearch={Boolean(requestIdFilter.trim())}
        page={page}
        pageSize={pageSize}
        setPage={setPage}
        setPageSize={(s) => {
          setPageSize(s)
          savePageSize(s)
          setPage(1)
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        toggleSort={toggleSort}
        allUsageColumns={allUsageColumns}
        visibleUsageColumns={visibleUsageColumns}
        hiddenColumns={hiddenColumns}
        onToggleColumn={toggleUsageColumn}
        onResetColumns={resetUsageColumns}
        onIpGeoBatchFailed={() =>
          toast.notify({ tone: 'danger', title: t('usage.ipGeo.batchFailed') })
        }
        errorRows={errorsQuery.data?.items ?? []}
        errorTotal={errorsQuery.data?.total ?? 0}
        errorLoading={errorsQuery.isPending}
        errPage={errPage}
        errPageSize={errPageSize}
        setErrPage={setErrPage}
        setErrPageSize={(s) => {
          setErrPageSize(s)
          setErrPage(1)
        }}
        selectedError={selectedError}
        selectedErrorDetail={errorDetailQuery.data ?? null}
        setSelectedError={setSelectedError}
      />
    </PearlWorkspaceShell>
  )
}

function UsageContent(props: {
  title: string
  headerActions: React.ReactNode
  isZh: boolean
  t: (k: string, p?: Record<string, string | number>) => string
  stats: import('@/api/contracts/usage').UsageStatsResponse | null
  prevStats: import('@/api/contracts/usage').UsageStatsResponse | null
  compareLabel: string
  statsLoading: boolean
  cacheHitPct: number | null
  trendKind: 'charge' | 'tokens'
  setTrendKind: (v: 'charge' | 'tokens') => void
  chartMode: TrendChartVariant
  setChartMode: (v: TrendChartVariant) => void
  trendData: import('@/api/contracts/usage').TrendDataPoint[]
  distKind: DistributionKind
  setDistKind: (v: DistributionKind) => void
  distMetric: DistributionMetric
  setDistMetric: (v: DistributionMetric) => void
  distItems: Array<{ id: string; label: string; value: number; requests: number; share: number }>
  distTotal: number
  ringSlices: Array<{ id: string; label: string; value: number; tone: (typeof DIST_TONES)[number] }>
  recordsRef: React.RefObject<HTMLDivElement | null>
  activeTab: 'usage' | 'errors'
  setActiveTab: (v: 'usage' | 'errors') => void
  requestIdInput: string
  setRequestIdInput: (v: string) => void
  commitRequestId: (v: string) => void
  apiKeyId: number | null
  setApiKeyId: (v: number | null) => void
  apiKeys: import('@/api/contracts/usage').UserApiKeySummary[]
  modelFilter: string
  setModelFilter: (v: string) => void
  modelOptions: string[]
  groupId: number | null
  setGroupId: (v: number | null) => void
  groups: import('@/api/contracts/channels').UserGroupItem[]
  showMoreFilters: boolean
  setShowMoreFilters: React.Dispatch<React.SetStateAction<boolean>>
  activeMoreCount: number
  requestType: string
  setRequestType: (v: string) => void
  compactionOnly: boolean | null
  setCompactionOnly: (v: boolean | null) => void
  subscriptionEnabled: boolean
  billingType: number | null
  setBillingType: (v: number | null) => void
  billingMode: string
  setBillingMode: (v: string) => void
  errCategory: string
  setErrCategory: (v: string) => void
  errStatusCode: number | null
  setErrStatusCode: (v: number | null) => void
  errModelInput: string
  setErrModelInput: (v: string) => void
  commitErrModel: (v: string) => void
  isRefreshing: boolean
  refreshAll: () => void
  resetFilters: () => void
  exporting: boolean
  exportCsv: () => Promise<void>
  logs: UsageLog[]
  logsLoading: boolean
  logsError: boolean
  totalLogs: number
  rawTotalLogs: number
  hasClientSearch: boolean
  page: number
  pageSize: number
  setPage: (p: number) => void
  setPageSize: (s: number) => void
  sortBy: string
  sortOrder: 'asc' | 'desc'
  toggleSort: (field: string) => void
  allUsageColumns: import('./PearlUsageTable').UsageColumnDef[]
  visibleUsageColumns: import('./PearlUsageTable').UsageColumnDef[]
  hiddenColumns: Set<UsageColumnKey>
  onToggleColumn: (key: UsageColumnKey) => void
  onResetColumns: () => void
  onIpGeoBatchFailed: () => void
  errorRows: UserErrorRequest[]
  errorTotal: number
  errorLoading: boolean
  errPage: number
  errPageSize: number
  setErrPage: (p: number) => void
  setErrPageSize: (s: number) => void
  selectedError: UserErrorRequest | null
  selectedErrorDetail: import('@/api/contracts/usage').UserErrorRequestDetail | null
  setSelectedError: (row: UserErrorRequest | null) => void
}) {
  const { t, isZh, stats, prevStats, compareLabel } = props
  useWorkspaceHeader(props.title, props.headerActions)

  const selectedErrorIndex = props.selectedError
    ? props.errorRows.findIndex((r) => r.id === props.selectedError!.id)
    : -1

  const avgDuration = stats?.average_duration_ms
  const durationDisplay =
    avgDuration == null || !Number.isFinite(avgDuration)
      ? '—'
      : avgDuration < 1000
        ? `${Math.round(avgDuration)}ms`
        : `${(avgDuration / 1000).toFixed(2)}s`

  const prevDurationDisplay =
    prevStats?.average_duration_ms != null && Number.isFinite(prevStats.average_duration_ms)
      ? prevStats.average_duration_ms < 1000
        ? `${Math.round(prevStats.average_duration_ms)}ms`
        : `${(prevStats.average_duration_ms / 1000).toFixed(2)}s`
      : undefined

  return (
    <div className="pearl-usage-surface">
      <section className="pearl-usage-analytics" aria-label={t('usage.summaryTitle')}>
        <div
          className={`pearl-usage-metrics${props.statsLoading ? ' is-loading' : ''}`}
          aria-busy={props.statsLoading}
        >
          <div className="analytics-totals">
            <div className="metric metric-requests">
              <span className="metric-label">{t('usage.totalRequests')}</span>
              <div className="metric-value-row">
                <strong className="metric-value">
                  {stats?.total_requests != null ? stats.total_requests.toLocaleString() : '—'}
                </strong>
                <MetricDeltaBadge
                  current={stats?.total_requests}
                  previous={prevStats?.total_requests}
                  compareLabel={compareLabel}
                  prevFormatted={prevStats?.total_requests?.toLocaleString()}
                />
              </div>
              <span className="metric-sub">{t('usage.inSelectedRange')}</span>
            </div>

            <div className="metric metric-tokens">
              <span className="metric-label">
                <span>{t('usage.totalTokens')}</span>
                {props.cacheHitPct != null ? (
                  <span className="cache-rate">
                    {t('usage.cacheHitRate')} <b>{props.cacheHitPct.toFixed(1)}%</b>
                  </span>
                ) : null}
              </span>
              <div className="metric-value-row">
                <strong className="metric-value">{compactNum(stats?.total_tokens)}</strong>
                <MetricDeltaBadge
                  current={stats?.total_tokens}
                  previous={prevStats?.total_tokens}
                  compareLabel={compareLabel}
                  prevFormatted={compactNum(prevStats?.total_tokens)}
                />
              </div>
              <div className="token-breakdown">
                <span className="token-input">
                  {t('usage.in')} {compactNum(stats?.total_input_tokens)}
                </span>
                <span className="token-output">
                  {t('usage.out')} {compactNum(stats?.total_output_tokens)}
                </span>
                <span className="token-cache">
                  {t('usage.cacheTotal')} {compactNum(stats?.total_cache_tokens)}
                </span>
              </div>
            </div>

            <div className="metric metric-primary">
              <span className="metric-label">{t('usage.totalCost')}</span>
              <div className="metric-value-row">
                <strong className="metric-value">{money4(stats?.total_actual_cost)}</strong>
                <MetricDeltaBadge
                  current={stats?.total_actual_cost}
                  previous={prevStats?.total_actual_cost}
                  compareLabel={compareLabel}
                  prevFormatted={money4(prevStats?.total_actual_cost)}
                />
              </div>
              {stats && Number.isFinite(stats.total_cost) ? (
                <span className="metric-sub">
                  {t('usage.standardCostShort')}{' '}
                  {stats.total_cost > stats.total_actual_cost ? (
                    <s>{money4(stats.total_cost)}</s>
                  ) : (
                    money4(stats.total_cost)
                  )}
                </span>
              ) : null}
            </div>

            <div className="metric metric-duration">
              <span className="metric-label">{t('usage.avgDuration')}</span>
              <div className="metric-value-row">
                <strong className="metric-value">{durationDisplay}</strong>
                <MetricDeltaBadge
                  current={stats?.average_duration_ms}
                  previous={prevStats?.average_duration_ms}
                  compareLabel={compareLabel}
                  prevFormatted={prevDurationDisplay}
                  invertGood
                />
              </div>
            </div>
          </div>
        </div>

        <div className="usage-charts-grid">
          <div className="usage-chart-panel">
            <div className="usage-chart-head">
              <UiSegmentedControl
                size="sm"
                value={props.trendKind}
                label={isZh ? '趋势维度' : 'Trend metric'}
                options={[
                  { value: 'charge', label: isZh ? '费用趋势' : 'Cost Trend' },
                  { value: 'tokens', label: isZh ? 'Token 趋势' : 'Token Trend' },
                ]}
                onValueChange={(v) => props.setTrendKind(v === 'tokens' ? 'tokens' : 'charge')}
              />
              <div
                className="usage-chart-icon-switch"
                role="group"
                aria-label={isZh ? '图表形态' : 'Chart type'}
              >
                <button
                  type="button"
                  className="usage-chart-icon-btn"
                  aria-pressed={props.chartMode === 'stacked'}
                  aria-label={isZh ? '堆叠面积' : 'Stacked Area'}
                  title={isZh ? '堆叠面积：分层占比对比' : 'Stacked Area comparison'}
                  onClick={() => props.setChartMode('stacked')}
                >
                  <Layers size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="usage-chart-icon-btn"
                  aria-pressed={props.chartMode === 'combo'}
                  aria-label={isZh ? '柱线双轴' : 'Combo Chart'}
                  title={isZh ? '柱线双轴：请求次数 + 趋势曲线' : 'Combo: Requests bars + Trend curve'}
                  onClick={() => props.setChartMode('combo')}
                >
                  <BarChart3 size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="usage-trend-canvas">
              <UsageTrendCanvas
                data={props.trendData}
                kind={props.trendKind}
                variant={props.chartMode}
                isZh={isZh}
                emptyText={t('common.noData')}
                height={228}
              />
            </div>
          </div>

          <div className="usage-chart-panel">
            <div className="usage-chart-head">
              <UiSegmentedControl
                size="sm"
                value={props.distKind}
                label={isZh ? '分布维度' : 'Distribution'}
                options={[
                  { value: 'model', label: isZh ? '模型分布' : 'Models' },
                  { value: 'group', label: isZh ? '分组分布' : 'Groups' },
                  { value: 'endpoint', label: isZh ? '端点分布' : 'Endpoints' },
                ]}
                onValueChange={(v) => props.setDistKind(String(v) as DistributionKind)}
              />
              <UiSegmentedControl
                size="sm"
                value={props.distMetric}
                label={isZh ? '分布指标' : 'Metric'}
                options={[
                  { value: 'actual_cost', label: isZh ? '费用' : 'Cost' },
                  { value: 'tokens', label: isZh ? 'Token 数' : 'Tokens' },
                ]}
                onValueChange={(v) => props.setDistMetric(v === 'tokens' ? 'tokens' : 'actual_cost')}
              />
            </div>

            {props.ringSlices.length === 0 ? (
              <div style={{ padding: 48, textAlign: 'center', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                {t('common.noData')}
              </div>
            ) : (
              <div className="usage-dist-body">
                <UiKineticRing
                  slices={props.ringSlices}
                  centerLabel={props.distItems[0]?.label || ''}
                  centerValue={
                    props.distMetric === 'actual_cost'
                      ? compactMoney(props.distTotal)
                      : compactNum(props.distTotal)
                  }
                  centerSub={
                    props.distItems[0] ? `${(props.distItems[0].share * 100).toFixed(1)}%` : ''
                  }
                  formatValue={(v) =>
                    props.distMetric === 'actual_cost' ? compactMoney(v) : compactNum(v)
                  }
                />
              </div>
            )}
          </div>
        </div>
      </section>

      <div ref={props.recordsRef} id="usage-detail-records" className="pearl-account-surface">
        <div className="usage-records-topbar">
          <UiSegmentedControl
            value={props.activeTab}
            size="sm"
            label={t('usage.title')}
            options={[
              { value: 'usage', label: t('usage.tabs.usage') },
              { value: 'errors', label: t('usage.tabs.errors') },
            ]}
            onValueChange={(v) => props.setActiveTab(v === 'errors' ? 'errors' : 'usage')}
          />
          {props.activeTab === 'usage' ? (
            <UsageIpGeoToolbar
              logs={props.logs}
              visible={props.visibleUsageColumns.some((c) => c.key === 'ip_address')}
              onBatchFailed={props.onIpGeoBatchFailed}
            />
          ) : null}
        </div>

        <div className="usage-filters-bar">
          <div className="usage-filters-left">
            {props.activeTab === 'usage' ? (
              <div className="usage-reqid-search">
                <Search size={13} className="usage-reqid-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="usage-reqid-input"
                  data-testid="usage-request-id-filter"
                  aria-label={isZh ? '按请求 ID 搜索' : 'Search by Request ID'}
                  value={props.requestIdInput}
                  placeholder={isZh ? '请求 ID (REQ / msg_...，=精确)' : 'Request ID (=exact)'}
                  onChange={(e) => props.setRequestIdInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') props.commitRequestId(props.requestIdInput)
                    if (e.key === 'Escape' && props.requestIdInput) props.commitRequestId('')
                  }}
                />
                {props.requestIdInput ? (
                  <button
                    type="button"
                    className="usage-reqid-clear"
                    aria-label={isZh ? '清空请求 ID' : 'Clear Request ID'}
                    onClick={() => props.commitRequestId('')}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}
            <PearlSelect
              value={props.apiKeyId != null ? String(props.apiKeyId) : ''}
              ariaLabel={t('usage.apiKeyFilter')}
              options={[
                { value: '', label: t('usage.allApiKeys') },
                ...props.apiKeys.map((k) => ({ value: String(k.id), label: k.name })),
              ]}
              onChange={(val) => props.setApiKeyId(val ? Number(val) : null)}
            />

            {props.activeTab === 'usage' ? (
              <>
                <PearlSelect
                  value={props.modelFilter}
                  ariaLabel={t('usage.model')}
                  options={[
                    { value: '', label: t('admin.usage.allModels') },
                    ...props.modelOptions.map((m) => ({ value: m, label: m })),
                  ]}
                  onChange={(val) => props.setModelFilter(val)}
                />
                <PearlSelect
                  value={props.groupId != null ? String(props.groupId) : ''}
                  ariaLabel={t('admin.usage.group')}
                  options={[
                    { value: '', label: t('admin.usage.allGroups') },
                    ...props.groups.map((g) => ({ value: String(g.id), label: g.name })),
                  ]}
                  onChange={(val) => props.setGroupId(val ? Number(val) : null)}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-expanded={props.showMoreFilters}
                  onClick={() => props.setShowMoreFilters((v) => !v)}
                >
                  {isZh
                    ? props.showMoreFilters
                      ? '收起高级筛选'
                      : '更多筛选'
                    : props.showMoreFilters
                      ? 'Less filters'
                      : 'More filters'}
                  {props.activeMoreCount > 0 ? (
                    <span className="badge badge-primary">{props.activeMoreCount}</span>
                  ) : null}
                </button>
              </>
            ) : (
              <>
                <div className="usage-reqid-search usage-err-model-search">
                  <Search size={13} className="usage-reqid-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="usage-reqid-input"
                    value={props.errModelInput}
                    aria-label={t('usage.errors.model')}
                    placeholder={t('usage.errors.model')}
                    onChange={(e) => props.setErrModelInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') props.commitErrModel(props.errModelInput)
                      if (e.key === 'Escape' && props.errModelInput) props.commitErrModel('')
                    }}
                  />
                  {props.errModelInput ? (
                    <button
                      type="button"
                      className="usage-reqid-clear"
                      aria-label={isZh ? '清空模型筛选' : 'Clear model filter'}
                      onClick={() => props.commitErrModel('')}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                <PearlSelect
                  value={props.errCategory}
                  ariaLabel={t('usage.errors.category')}
                  options={[
                    { value: '', label: t('usage.errors.allCategories') },
                    ...ERROR_CATEGORIES.map((c) => ({
                      value: c,
                      label: t(`usage.errors.categories.${c}`),
                    })),
                  ]}
                  onChange={(val) => props.setErrCategory(val)}
                />
                <PearlSelect
                  value={props.errStatusCode != null ? String(props.errStatusCode) : ''}
                  ariaLabel={t('usage.errors.status')}
                  options={[
                    { value: '', label: t('usage.errors.allStatuses') },
                    ...ERROR_STATUS_CODES.map((code) => ({
                      value: String(code),
                      label: String(code),
                    })),
                  ]}
                  onChange={(val) => props.setErrStatusCode(val ? Number(val) : null)}
                />
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className="pearl-order-count"
              role="status"
              aria-live="polite"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {props.activeTab === 'usage'
                ? props.hasClientSearch
                  ? isZh
                    ? `本页筛选命中 ${props.logs.length} 条 · 共 ${props.rawTotalLogs} 条`
                    : `${props.logs.length} matched on page · ${props.rawTotalLogs} total`
                  : isZh
                    ? `${props.logs.length} / ${props.rawTotalLogs} 条`
                    : `${props.logs.length} / ${props.rawTotalLogs}`
                : isZh
                  ? `${props.errorRows.length} / ${props.errorTotal} 条`
                  : `${props.errorRows.length} / ${props.errorTotal}`}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={props.isRefreshing}
              onClick={props.refreshAll}
            >
              <RefreshCw
                size={13}
                className={props.isRefreshing ? 'animate-spin' : undefined}
                aria-hidden="true"
              />
              {t('common.refresh')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={props.resetFilters}
            >
              <RotateCcw size={13} aria-hidden="true" />
              {t('common.reset')}
            </button>
            {props.activeTab === 'usage' ? (
              <UsageColumnSettingsMenu
                columns={props.allUsageColumns}
                hiddenColumns={props.hiddenColumns}
                onToggleColumn={props.onToggleColumn}
                onResetColumns={props.onResetColumns}
              />
            ) : null}
            {props.activeTab === 'usage' ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={props.exporting}
                onClick={() => void props.exportCsv()}
              >
                <Download size={13} />
                {props.exporting ? t('usage.exporting') : t('usage.exportCsv')}
              </button>
            ) : null}
          </div>
        </div>

        {props.activeTab === 'usage' && props.showMoreFilters ? (
          <div className="usage-filters-more">
            <label>
              {t('usage.type')}
              <PearlSelect
                value={props.requestType}
                ariaLabel={t('usage.type')}
                options={[
                  { value: '', label: t('admin.usage.allTypes') },
                  { value: 'ws_v2', label: t('usage.ws') },
                  { value: 'live', label: t('usage.live') },
                  { value: 'stream', label: t('usage.stream') },
                  { value: 'sync', label: t('usage.sync') },
                ]}
                onChange={(val) => props.setRequestType(val)}
              />
            </label>
            <label>
              {t('usage.compactionFilter')}
              <PearlSelect
                value={props.compactionOnly === true ? 'true' : ''}
                ariaLabel={t('usage.compactionFilter')}
                options={[
                  { value: '', label: t('usage.allCompactionTypes') },
                  { value: 'true', label: t('usage.compactionOnly') },
                ]}
                onChange={(val) => props.setCompactionOnly(val === 'true' ? true : null)}
              />
            </label>
            {props.subscriptionEnabled ? (
              <label>
                {t('admin.usage.billingType')}
                <PearlSelect
                  value={props.billingType != null ? String(props.billingType) : ''}
                  ariaLabel={t('admin.usage.billingType')}
                  options={[
                    { value: '', label: t('admin.usage.allBillingTypes') },
                    { value: '0', label: t('admin.usage.billingTypeBalance') },
                    { value: '1', label: t('admin.usage.billingTypeSubscription') },
                  ]}
                  onChange={(val) => props.setBillingType(val === '' ? null : Number(val))}
                />
              </label>
            ) : null}
            <label>
              {t('admin.usage.billingMode')}
              <PearlSelect
                value={props.billingMode}
                ariaLabel={t('admin.usage.billingMode')}
                options={[
                  { value: '', label: t('admin.usage.allBillingModes') },
                  { value: 'token', label: t('admin.usage.billingModeToken') },
                  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
                  { value: 'image', label: t('admin.usage.billingModeImage') },
                  { value: 'video', label: t('admin.usage.billingModeVideo') },
                ]}
                onChange={(val) => props.setBillingMode(val)}
              />
            </label>
          </div>
        ) : null}

        {props.activeTab === 'usage' ? (
          <>
            <PearlUsageTable
              logs={props.logs}
              loading={props.logsLoading}
              error={props.logsError}
              columns={props.visibleUsageColumns}
              sortBy={props.sortBy}
              sortOrder={props.sortOrder}
              onToggleSort={props.toggleSort}
              onRetry={props.refreshAll}
            />
            {props.totalLogs > 0 ? (
              <div className="usage-table-foot">
                <PearlPagination
                  page={props.page}
                  total={props.totalLogs}
                  pageSize={props.pageSize}
                  onPageChange={props.setPage}
                  onPageSizeChange={props.setPageSize}
                />
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="usage-table-scroll">
              <table className="usage-table">
                <thead>
                  <tr>
                    <th>{t('usage.errors.keyName')}</th>
                    <th>{t('usage.errors.model')}</th>
                    <th>{t('usage.errors.category')}</th>
                    <th>{t('usage.errors.status')}</th>
                    <th>{t('usage.time')}</th>
                    <th className="usage-error-chevron-col" aria-label={isZh ? '查看详情' : 'Details'} />
                  </tr>
                </thead>
                <tbody>
                  {props.errorLoading && props.errorRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '14px 16px' }}>
                        <UiSkeleton variant="table" rows={5} columns={5} label={t('common.loading')} />
                      </td>
                    </tr>
                  ) : props.errorRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)' }}>
                        {t('common.noData')}
                      </td>
                    </tr>
                  ) : (
                    props.errorRows.map((row) => (
                      <tr
                        key={row.id}
                        className="usage-error-row"
                        role="button"
                        tabIndex={0}
                        aria-label={
                          isZh
                            ? `查看错误详情：${row.model || row.category || row.id}`
                            : `View error details: ${row.model || row.category || row.id}`
                        }
                        onClick={() => props.setSelectedError(row)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            props.setSelectedError(row)
                          }
                        }}
                      >
                        <td data-label={t('usage.errors.keyName')}>{row.api_key_name || '—'}</td>
                        <td data-cell="primary" data-label={t('usage.errors.model')} style={{ fontFamily: 'var(--font-mono)' }}>{row.model || '—'}</td>
                        <td data-label={t('usage.errors.category')}>
                          <span className="badge badge-warning">{row.category || '—'}</span>
                        </td>
                        <td data-label={t('usage.errors.status')}>
                          <span className="badge badge-danger">{row.status_code || '—'}</span>
                        </td>
                        <td data-label={t('usage.time')} style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                          {new Date(row.created_at).toLocaleString()}
                        </td>
                        <td data-cell="actions" className="usage-error-chevron-cell">
                          <ChevronRight size={14} className="usage-error-chevron" aria-hidden="true" />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {props.errorTotal > 0 ? (
              <div className="usage-table-foot">
                <PearlPagination
                  page={props.errPage}
                  total={props.errorTotal}
                  pageSize={props.errPageSize}
                  onPageChange={props.setErrPage}
                  onPageSizeChange={props.setErrPageSize}
                />
              </div>
            ) : null}
          </>
        )}
      </div>

      <UiDrawer
        open={props.selectedError !== null}
        side="right"
        onOpenChange={(open) => {
          if (!open) props.setSelectedError(null)
        }}
        title={isZh ? '错误请求详情' : 'Error Request Details'}
        pager={
          selectedErrorIndex >= 0
            ? {
                current: selectedErrorIndex + 1,
                total: props.errorRows.length,
                prevLabel: isZh ? '上一条' : 'Prev',
                nextLabel: isZh ? '下一条' : 'Next',
              }
            : undefined
        }
        onPrev={() => {
          if (selectedErrorIndex > 0) props.setSelectedError(props.errorRows[selectedErrorIndex - 1])
        }}
        onNext={() => {
          if (selectedErrorIndex >= 0 && selectedErrorIndex < props.errorRows.length - 1) {
            props.setSelectedError(props.errorRows[selectedErrorIndex + 1])
          }
        }}
      >
        {props.selectedError ? (
          (() => {
            const detail = props.selectedErrorDetail
            const errRequestId =
              (detail && detail.id === props.selectedError.id ? detail.request_id : undefined) ||
              undefined
            const errEndpoint =
              (detail && detail.id === props.selectedError.id ? detail.inbound_endpoint : undefined) ||
              undefined
            const errMsg =
              (detail && detail.id === props.selectedError.id ? detail.error_message : undefined) ||
              props.selectedError.error_message ||
              ''
            return (
              <div className="usage-error-detail-card">
                <div className="usage-error-detail-row">
                  <span>{t('usage.errors.keyName')}</span>
                  <strong>{props.selectedError.api_key_name || '—'}</strong>
                </div>
                <div className="usage-error-detail-row">
                  <span>{isZh ? '模型' : 'Model'}</span>
                  <strong className="is-mono">{props.selectedError.model || '—'}</strong>
                </div>
                <div className="usage-error-detail-row">
                  <span>{isZh ? '状态码' : 'Status'}</span>
                  <strong>{props.selectedError.status_code ?? '—'}</strong>
                </div>
                <div className="usage-error-detail-row">
                  <span>{isZh ? '错误分类' : 'Category'}</span>
                  <strong>{props.selectedError.category || '—'}</strong>
                </div>
                {errRequestId ? (
                  <div className="usage-error-detail-row">
                    <span>{isZh ? '请求 ID' : 'Request ID'}</span>
                    <div className="usage-error-detail-copyable">
                      <strong className="is-mono">{errRequestId}</strong>
                      <CopyActionButton
                        text={errRequestId}
                        iconOnly
                        iconSize={12}
                        className="usage-id-copy"
                        ariaLabel={isZh ? '复制请求 ID' : 'Copy Request ID'}
                        toastMessage={isZh ? '已复制请求 ID' : 'Copied Request ID'}
                      />
                    </div>
                  </div>
                ) : null}
                {errEndpoint ? (
                  <div className="usage-error-detail-row">
                    <span>{isZh ? '入站端点' : 'Endpoint'}</span>
                    <strong className="is-mono">{errEndpoint}</strong>
                  </div>
                ) : null}
                <div className="usage-error-detail-row">
                  <span>{t('usage.time')}</span>
                  <strong>{new Date(props.selectedError.created_at).toLocaleString()}</strong>
                </div>
                <div className="usage-error-detail-message">
                  <div className="usage-error-detail-message-head">
                    <span>{isZh ? '错误信息' : 'Message'}</span>
                    {errMsg ? (
                      <CopyActionButton
                        text={errMsg}
                        iconSize={12}
                        className="btn btn-ghost btn-xs"
                        label={isZh ? '复制错误' : 'Copy'}
                        toastMessage={isZh ? '已复制错误信息' : 'Copied error message'}
                      />
                    ) : null}
                  </div>
                  <pre className="usage-error-detail-pre">{errMsg || '—'}</pre>
                </div>
              </div>
            )
          })()
        ) : null}
      </UiDrawer>
    </div>
  )
}
