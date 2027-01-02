/**
 * /keys — 1:1 Pearl API Keys workbench carrying the user's streamlined row actions:
 * Main site: [一键接入] [编辑] [用量] [禁用·启用] [···] (接入向导 / CC Switch / Magpie / 删除)
 * Subsite:   [接入向导] [编辑] [用量] [禁用·启用] [···] (CC Switch / Magpie / 删除)
 * Never includes the bulky inline CLI 配置 button.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  Compass,
  GitBranch,
  KeyRound,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import {
  UiBadge,
  UiDialog,
  UiDrawer,
  UiDropdownMenu,
  UiSkeleton,
  useToast,
  type UiMenuItem,
} from '@ai-design-system/react/primitives'
import { UiBulkActionBar } from '@ai-design-system/react/domain'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlGroupBadge } from '@/components/PearlGroupBadge'
import { PearlPagination } from '@/components/PearlPagination'
import { PearlSelect } from '@/components/PearlSelect'
import { channelsDomain } from '@/api/domains/channels'
import { keysDomain } from '@/api/domains/keys'
import type { ApiKey, CreateApiKeyRequest, UpdateApiKeyRequest } from '@/api/contracts/keys'
import { useAppStore } from '@/stores/app'
import { readSavedPageSize, savePageSize } from '@/lib/persistence'
import { formatDateTime } from '@/lib/format'
import { KeyGroupMenu, canUseAsFallbackGroup } from './KeyGroupMenu'

function maskApiKey(key: string): string {
  if (!key || key.length <= 12) return key || '—'
  return `${key.slice(0, 8)}…${key.slice(-4)}`
}

function formatRelativeKeyTime(
  value: string | null | undefined,
  t: (k: string, p?: Record<string, string | number>) => string,
): string {
  if (!value) return t('keys.neverUsed')
  const ts = new Date(value).getTime()
  if (!Number.isFinite(ts)) return formatDateTime(value)
  const diffMin = Math.floor((Date.now() - ts) / 60_000)
  if (diffMin < 1) return t('keys.justNow')
  if (diffMin < 60) return t('keys.minutesAgo', { n: diffMin })
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return t('keys.hoursAgo', { n: diffHours })
  return t('keys.daysAgo', { n: Math.floor(diffHours / 24) })
}

function KeysContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const isSubsite = useAppStore((s) => s.isSubsite)
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl)
  const siteName = useAppStore((s) => s.siteName)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(() => readSavedPageSize(20))
  const [search, setSearch] = useState(() => searchParams.get('q') || '')
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '')
  const [groupFilter, setGroupFilter] = useState(() => searchParams.get('group') || '')

  useEffect(() => {
    const next = new URLSearchParams(searchParams)
    if (debouncedSearch.trim()) next.set('q', debouncedSearch.trim())
    else next.delete('q')
    if (statusFilter) next.set('status', statusFilter)
    else next.delete('status')
    if (groupFilter) next.set('group', groupFilter)
    else next.delete('group')
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [debouncedSearch, groupFilter, searchParams, setSearchParams, statusFilter])
  const selectAllRef = useRef<HTMLInputElement | null>(null)
  const [groupPicker, setGroupPicker] = useState<{
    row: ApiKey
    anchorEl: HTMLElement
  } | null>(null)
  const [switchingKeyId, setSwitchingKeyId] = useState<number | null>(null)
  const [quickWhitelistingKeyId, setQuickWhitelistingKeyId] = useState<number | null>(null)
  const [autoFallbackTarget, setAutoFallbackTarget] = useState<ApiKey | null>(null)
  const [autoFallbackEnabled, setAutoFallbackEnabled] = useState(false)
  const [autoFallbackIds, setAutoFallbackIds] = useState<number[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  // Modals / Drawers
  const [showCreate, setShowCreate] = useState(false)
  const [createdKey, setCreatedKey] = useState<ApiKey | null>(null)
  const [editTarget, setEditTarget] = useState<ApiKey | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ApiKey | null>(null)
  const [usageTarget, setUsageTarget] = useState<ApiKey | null>(null)
  const [showBatchEdit, setShowBatchEdit] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Form state
  const [formName, setFormName] = useState('')
  const [formGroupId, setFormGroupId] = useState<string>('')
  const [formQuota, setFormQuota] = useState('')
  const [formExpiresDays, setFormExpiresDays] = useState('')
  const [formMaxConc, setFormMaxConc] = useState('')
  const [formCustomKey, setFormCustomKey] = useState('')
  const [formIpWhitelist, setFormIpWhitelist] = useState('')
  const [batchGroupId, setBatchGroupId] = useState('')
  const [batchStatus, setBatchStatus] = useState<'' | 'active' | 'inactive'>('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch((prev) => {
        if (prev !== search) setPage(1)
        return search
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (searchParams.get('action') === 'create') {
      setCreatedKey(null)
      setShowCreate(true)
      const next = new URLSearchParams(searchParams)
      next.delete('action')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  useEffect(() => {
    const closeAll = () => {
      setGroupPicker(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll()
    }
    window.addEventListener('click', closeAll)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', closeAll)
    return () => {
      window.removeEventListener('click', closeAll)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', closeAll)
    }
  }, [])

  const groupsQuery = useQuery({
    queryKey: ['user-available-groups'],
    queryFn: ({ signal }) => channelsDomain.getAvailableGroups(signal),
    staleTime: 60_000,
  })

  const keysQuery = useQuery({
    queryKey: ['user-api-keys', page, pageSize, debouncedSearch, statusFilter, groupFilter],
    queryFn: ({ signal }) =>
      keysDomain.list(
        page,
        pageSize,
        {
          search: debouncedSearch.trim() || undefined,
          status: statusFilter || undefined,
          group_id: groupFilter ? Number(groupFilter) : undefined,
        },
        signal,
      ),
  })

  const items = keysQuery.data?.items ?? []
  const keyIds = useMemo(() => items.map((k) => k.id), [items])

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate =
        selectedIds.length > 0 && selectedIds.length < items.length
    }
  }, [items.length, selectedIds.length])

  const usageStatsQuery = useQuery({
    queryKey: ['user-api-keys-batch-usage', keyIds.join(',')],
    enabled: keyIds.length > 0,
    queryFn: ({ signal }) => keysDomain.getBatchUsage(keyIds, signal),
    staleTime: 30_000,
  })

  const dailyUsageQuery = useQuery({
    queryKey: ['user-api-key-daily-usage', usageTarget?.id],
    enabled: Boolean(usageTarget),
    queryFn: ({ signal }) => keysDomain.getDailyUsage(usageTarget!.id, 30, signal),
  })

  const groups = groupsQuery.data ?? []
  const usageMap = usageStatsQuery.data?.stats ?? {}

  const gatewayEndpoint = useMemo(() => {
    const base = String(apiBaseUrl || '').trim()
    if (base) return base.replace(/\/+$/, '').replace(/\/v1$/, '')
    return typeof window !== 'undefined' ? window.location.origin : ''
  }, [apiBaseUrl])

  const kpi = useMemo(() => {
    const total = keysQuery.data?.total ?? items.length
    const active = items.filter((k) => k.status === 'active').length
    let today = 0
    let recent30 = 0
    for (const st of Object.values(usageMap)) {
      today += st.today_actual_cost || 0
      recent30 += st.total_actual_cost || 0
    }
    return { total, active, today, recent30 }
  }, [items, keysQuery.data?.total, usageMap])

  function openCreateDialog() {
    setCreatedKey(null)
    setFormName('')
    setFormGroupId(groups[0] ? String(groups[0].id) : '')
    setFormQuota('')
    setFormExpiresDays('')
    setFormMaxConc('')
    setFormCustomKey('')
    setFormIpWhitelist('')
    setShowCreate(true)
  }

  function openEditDialog(row: ApiKey) {
    setEditTarget(row)
    setFormName(row.name)
    setFormGroupId(row.group_id != null ? String(row.group_id) : '')
    setFormQuota(row.quota ? String(row.quota) : '')
    setFormMaxConc(row.max_concurrency ? String(row.max_concurrency) : '')
    setFormIpWhitelist((row.ip_whitelist ?? []).join('\n'))
  }

  function launchOneClickConnect(row: ApiKey) {
    const params = new URLSearchParams({
      key: row.key,
      name: row.name,
      endpoint: `${gatewayEndpoint}/v1`,
      platform: row.group?.platform || 'openai',
    })
    toast.notify({
      tone: 'info',
      title: isZh ? '正在唤起 OHLao 桌面端一键接入…' : 'Launching OHLao desktop connect…',
      description: isZh
        ? '如未自动弹窗，请确认已安装桌面客户端，或使用接入向导手动配置。'
        : 'If nothing opened, verify the desktop app is installed or use the Connection Guide.',
    })
    window.location.href = `ohlao://connect?${params.toString()}`
  }

  function launchMagpie(row: ApiKey) {
    const params = new URLSearchParams({
      name: row.name,
      key: row.key,
      base_url: `${gatewayEndpoint}/v1`,
    })
    toast.notify({
      tone: 'info',
      title: isZh ? '正在唤起 Magpie 导入密钥…' : 'Launching Magpie import…',
      description: isZh
        ? '如未自动打开，请确认本机已安装 Magpie。'
        : 'If nothing opened, verify Magpie is installed locally.',
    })
    window.location.href = `magpie://import?${params.toString()}`
  }

  function launchCCSwitch(row: ApiKey) {
    const params = new URLSearchParams({
      resource: 'provider',
      app: row.group?.platform === 'anthropic' ? 'claude' : 'codex',
      name: `${siteName}-${row.name}`,
      endpoint: gatewayEndpoint,
      apiKey: row.key,
    })
    toast.notify({
      tone: 'info',
      title: isZh ? '正在唤起 CC Switch 导入配置…' : 'Launching CC Switch import…',
      description: isZh
        ? '如未自动打开，请确认本机已安装 CC Switch。'
        : 'If nothing opened, verify CC Switch is installed locally.',
    })
    window.location.href = `ccswitch://v1/import?${params.toString()}`
  }

  function goToConnectGuide(row: ApiKey) {
    const q = row.group_id ? `?group=${row.group_id}` : ''
    void navigate(`/keys/connect${q}`)
  }

  function canQuickWhitelistIp(row: ApiKey): boolean {
    const ip = row.last_used_ip?.trim()
    if (!ip) return false
    const list = row.ip_whitelist ?? []
    return !list.some((item) => item.trim() === ip)
  }

  async function quickWhitelistLastIp(row: ApiKey) {
    const ip = row.last_used_ip?.trim()
    if (!ip || quickWhitelistingKeyId === row.id) return
    setQuickWhitelistingKeyId(row.id)
    try {
      const nextList = Array.from(new Set([...(row.ip_whitelist ?? []), ip]))
      await keysDomain.update(row.id, { ip_whitelist: nextList })
      toast.notify({ title: t('keys.quickWhitelistSuccess', { ip }), tone: 'success' })
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch {
      toast.notify({ title: t('keys.quickWhitelistFailed'), tone: 'danger' })
    } finally {
      setQuickWhitelistingKeyId(null)
    }
  }

  function openAutoFallbackDialog(row: ApiKey) {
    setAutoFallbackTarget(row)
    setAutoFallbackEnabled(Boolean(row.group_fallback_enabled))
    setAutoFallbackIds(Array.isArray(row.fallback_group_ids) ? [...row.fallback_group_ids] : [])
  }

  const fallbackInvalid = autoFallbackEnabled && autoFallbackIds.length === 0

  async function handleSaveAutoFallback(e: FormEvent) {
    e.preventDefault()
    if (!autoFallbackTarget || submitting || fallbackInvalid) return
    setSubmitting(true)
    try {
      await keysDomain.update(autoFallbackTarget.id, {
        group_fallback_enabled: autoFallbackEnabled,
        fallback_group_ids: autoFallbackEnabled ? autoFallbackIds : [],
      })
      toast.notify({
        title: isZh ? '自动分组配置已保存' : 'Automatic fallback saved',
        tone: 'success',
      })
      setAutoFallbackTarget(null)
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch {
      toast.notify({
        title: isZh ? '保存自动分组失败' : 'Failed to save fallback settings',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault()
    if (!formName.trim() || submitting) return
    setSubmitting(true)
    try {
      const payload: CreateApiKeyRequest = {
        name: formName.trim(),
        group_id: formGroupId ? Number(formGroupId) : null,
      }
      if (formCustomKey.trim()) payload.custom_key = formCustomKey.trim()
      if (Number(formQuota) > 0) payload.quota = Number(formQuota)
      if (Number(formExpiresDays) > 0) payload.expires_in_days = Number(formExpiresDays)
      if (Number(formMaxConc) > 0) payload.max_concurrency = Number(formMaxConc)
      const ips = formIpWhitelist
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (ips.length > 0) payload.ip_whitelist = ips

      const created = await keysDomain.create(payload)
      setCreatedKey(created)
      toast.notify({ title: t('keys.keyCreatedSuccess'), tone: 'success' })
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('keys.failedToSave'),
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault()
    if (!editTarget || !formName.trim() || submitting) return
    setSubmitting(true)
    try {
      const payload: UpdateApiKeyRequest = {
        name: formName.trim(),
        group_id: formGroupId ? Number(formGroupId) : null,
        quota: formQuota ? Number(formQuota) : 0,
        max_concurrency: formMaxConc ? Number(formMaxConc) : 0,
        ip_whitelist: formIpWhitelist
          .split(/[\n,]/)
          .map((s) => s.trim())
          .filter(Boolean),
      }
      await keysDomain.update(editTarget.id, payload)
      setEditTarget(null)
      toast.notify({ title: t('keys.keyUpdatedSuccess'), tone: 'success' })
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('keys.failedToSave'),
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleQuickSwitchGroup(row: ApiKey, nextGroupId: number | null) {
    setGroupPicker(null)
    if ((row.group_id ?? null) === nextGroupId) return
    setSwitchingKeyId(row.id)
    try {
      await keysDomain.update(row.id, { group_id: nextGroupId })
      const targetName =
        nextGroupId == null
          ? isZh
            ? '未绑定'
            : 'Unassigned'
          : groups.find((g) => g.id === nextGroupId)?.name || `#${nextGroupId}`
      toast.notify({
        title: isZh ? `已切换分组至 ${targetName}` : `Switched group to ${targetName}`,
        tone: 'success',
      })
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('keys.failedToSave'),
        tone: 'danger',
      })
    } finally {
      setSwitchingKeyId((prev) => (prev === row.id ? null : prev))
    }
  }

  function openGroupPickerMenu(row: ApiKey, trigger: HTMLElement) {
    if (groupPicker?.row.id === row.id) {
      setGroupPicker(null)
      return
    }
    setGroupPicker({ row, anchorEl: trigger })
  }

  const fallbackCandidates = useMemo(() => {
    if (!autoFallbackTarget) return []
    return groups.filter((g) => canUseAsFallbackGroup(groups, autoFallbackTarget.group_id, g.id))
  }, [autoFallbackTarget, groups])

  const keysQueryKey = useMemo(
    () => ['user-api-keys', page, pageSize, debouncedSearch, statusFilter, groupFilter] as const,
    [debouncedSearch, groupFilter, page, pageSize, statusFilter],
  )

  function applyOptimisticKeyStatus(keyId: number, status: 'active' | 'inactive') {
    queryClient.setQueryData(
      keysQueryKey,
      (prev: Awaited<ReturnType<typeof keysDomain.list>> | undefined) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => (item.id === keyId ? { ...item, status } : item)),
            }
          : prev,
    )
    setUsageTarget((cur) => (cur && cur.id === keyId ? { ...cur, status } : cur))
  }

  async function handleToggleStatus(
    row: ApiKey,
    opts?: { skipUndo?: boolean; targetStatus?: 'active' | 'inactive' },
  ) {
    const prev: 'active' | 'inactive' = row.status === 'active' ? 'active' : 'inactive'
    const next: 'active' | 'inactive' = opts?.targetStatus ?? (prev === 'active' ? 'inactive' : 'active')
    applyOptimisticKeyStatus(row.id, next)
    try {
      await keysDomain.toggleStatus(row.id, next)
      toast.notify({
        title: next === 'active' ? t('keys.keyEnabledSuccess') : t('keys.keyDisabledSuccess'),
        tone: 'success',
        ...(opts?.skipUndo
          ? {}
          : {
              undoLabel: isZh ? '撤销' : 'Undo',
              onUndo: () => {
                void handleToggleStatus({ ...row, status: next }, { skipUndo: true, targetStatus: prev })
              },
            }),
      })
      void queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch (err) {
      applyOptimisticKeyStatus(row.id, prev)
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('keys.failedToUpdateStatus'),
        tone: 'danger',
      })
    }
  }

  const usageTargetIndex = useMemo(
    () => (usageTarget ? items.findIndex((k) => k.id === usageTarget.id) : -1),
    [items, usageTarget],
  )

  async function handleDeleteConfirm() {
    if (!deleteTarget || submitting) return
    setSubmitting(true)
    try {
      await keysDomain.deleteKey(deleteTarget.id)
      setDeleteTarget(null)
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id))
      toast.notify({ title: t('keys.keyDeletedSuccess'), tone: 'success' })
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('keys.failedToDelete'),
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleBatchUpdate(e: FormEvent) {
    e.preventDefault()
    if (selectedIds.length === 0 || submitting) return
    const updates: UpdateApiKeyRequest = {}
    if (batchGroupId) updates.group_id = Number(batchGroupId)
    if (batchStatus) updates.status = batchStatus
    if (Object.keys(updates).length === 0) return
    setSubmitting(true)
    try {
      const res = await keysDomain.bulkUpdate(selectedIds, updates)
      toast.notify({
        title: isZh
          ? `批量更新完成：成功 ${res.succeededIds.length} 条${res.failures.length ? `，失败 ${res.failures.length} 条` : ''}`
          : `Updated ${res.succeededIds.length} keys`,
        tone: res.failures.length ? 'warning' : 'success',
      })
      setShowBatchEdit(false)
      setBatchGroupId('')
      setBatchStatus('')
      setSelectedIds([])
      await queryClient.invalidateQueries({ queryKey: ['user-api-keys'] })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('keys.failedToSave'),
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const hasActiveFilters = Boolean(search.trim() || statusFilter || groupFilter)

  const headerActions = useMemo(
    () => (
      <div className="b3-row">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={keysQuery.isFetching}
          onClick={() => void keysQuery.refetch()}
        >
          <RefreshCw
            size={15}
            className={keysQuery.isFetching ? 'animate-spin' : undefined}
            aria-hidden="true"
          />
          <span>{t('common.refresh')}</span>
        </button>
        <button type="button" className="btn btn-primary" onClick={openCreateDialog}>
          <Plus size={15} />
          <span>{t('keys.createKey')}</span>
        </button>
      </div>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keysQuery.isFetching, t, groups],
  )

  return (
    <PearlAccountPage title={t('keys.title')} actions={headerActions}>
      <div className="b3-stack">
        {/* KPI strip */}
        <div className="b3-grid-4">
          <div className="pearl-account-surface b3-pad">
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
              {isZh ? '密钥总数' : 'Total Keys'}
            </span>
            <div style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }} className="font-mono">
              {kpi.total}
            </div>
          </div>
          <div className="pearl-account-surface b3-pad">
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
              {isZh ? '活跃密钥' : 'Active Keys'}
            </span>
            <div
              style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4, color: 'var(--success)' }}
              className="font-mono"
            >
              {kpi.active}
            </div>
          </div>
          <div className="pearl-account-surface b3-pad">
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
              {isZh ? '今日消耗' : 'Today Cost'}
            </span>
            <div style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }} className="font-mono">
              ${kpi.today.toFixed(4)}
            </div>
          </div>
          <div className="pearl-account-surface b3-pad">
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
              {isZh ? '近30天消耗' : '30d Total Cost'}
            </span>
            <div style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }} className="font-mono">
              ${kpi.recent30.toFixed(4)}
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="pearl-account-surface b3-pad b3-between keys-filter-bar">
          <div className="b3-row" style={{ flex: 1 }}>
            <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
              <Search
                size={14}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                className="input"
                style={{ paddingLeft: 36, width: '100%' }}
                value={search}
                placeholder={t('keys.searchPlaceholder')}
                onChange={(e) => {
                  setSearch(e.target.value)
                }}
              />
            </div>
            <PearlSelect
              value={statusFilter}
              ariaLabel={isZh ? '状态筛选' : 'Status filter'}
              options={[
                { value: '', label: isZh ? '全部状态' : 'All status' },
                { value: 'active', label: t('common.active') },
                { value: 'inactive', label: t('common.inactive') },
              ]}
              onChange={(val) => {
                setStatusFilter(val)
                setPage(1)
              }}
            />
            <PearlSelect
              value={groupFilter}
              ariaLabel={isZh ? '分组筛选' : 'Group filter'}
              options={[
                { value: '', label: isZh ? '全部分组' : 'All groups' },
                ...groups.map((g) => ({ value: String(g.id), label: g.name })),
              ]}
              onChange={(val) => {
                setGroupFilter(val)
                setPage(1)
              }}
            />
          </div>
        </div>

        {/* Table */}
        <div className="pearl-account-surface" style={{ overflow: 'visible' }}>
          {keysQuery.isLoading ? (
            <div style={{ padding: 18 }}>
              <UiSkeleton variant="table" rows={6} columns={6} label={t('common.loading')} />
            </div>
          ) : keysQuery.isError ? (
            <div className="workspace-error" role="alert" style={{ margin: 16 }}>
              <span>
                {(keysQuery.error as { message?: string })?.message || t('workspace.loadFailed')}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={keysQuery.isFetching}
                onClick={() => void keysQuery.refetch()}
              >
                {t('workspace.retry')}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="pearl-empty-cta" style={{ padding: 48 }}>
              <KeyRound size={28} style={{ color: 'var(--muted)' }} />
              <p style={{ fontSize: 'var(--fs-md)', fontWeight: 500 }}>
                {hasActiveFilters
                  ? isZh
                    ? '当前筛选条件下没有匹配的密钥'
                    : 'No API keys match your filters'
                  : t('keys.noKeysYet')}
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSearch('')
                    setDebouncedSearch('')
                    setStatusFilter('')
                    setGroupFilter('')
                    setPage(1)
                  }}
                >
                  {isZh ? '清空筛选' : 'Clear filters'}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={openCreateDialog}>
                  <Plus size={15} />
                  {t('keys.createKey')}
                </button>
              )}
            </div>
          ) : (
            <div className="b3-table-wrap">
              <table className="b3-table keys-table">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label={isZh ? '全选' : 'Select all'}
                        checked={items.length > 0 && selectedIds.length === items.length}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? items.map((k) => k.id) : [])
                        }
                      />
                    </th>
                    <th>{t('keys.nameLabel')}</th>
                    <th>{t('keys.group')}</th>
                    <th className="keys-conc-col">{t('keys.concurrencyAndQuota')}</th>
                    <th>{t('keys.ipWhitelist')}</th>
                    <th>{isZh ? '用量' : 'Usage'}</th>
                    <th>{t('common.status')}</th>
                    <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => {
                    const st = usageMap[String(row.id)]
                    const isActive = row.status === 'active'
                    const wlCount = row.ip_whitelist?.length ?? 0
                    const curConc = row.current_concurrency ?? 0
                    const maxConc = row.max_concurrency ?? 0
                    return (
                      <tr key={row.id}>
                        <td data-cell="select">
                          <input
                            type="checkbox"
                            aria-label={row.name}
                            checked={selectedIds.includes(row.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, row.id]
                                  : prev.filter((id) => id !== row.id),
                              )
                            }
                          />
                        </td>
                        <td className="keys-name-col" data-cell="primary" data-label={t('keys.nameLabel')}>
                          <div className="keys-name-title" title={row.name}>
                            {row.name}
                          </div>
                          <div className="keys-inline-secret-row">
                            <code className="font-mono keys-secret-code">
                              {maskApiKey(row.key)}
                            </code>
                            <CopyActionButton
                              text={row.key}
                              iconOnly
                              iconSize={13}
                              className="keys-copy-mini"
                              ariaLabel={t('common.copy')}
                              title={t('common.copy')}
                              toastMessage={t('keys.copied')}
                              style={{
                                width: 28,
                                height: 28,
                                minWidth: 28,
                                minHeight: 28,
                              }}
                            />
                          </div>
                          {row.expires_at ? (
                            <div className="keys-name-meta">
                              {isZh ? '到期: ' : 'Exp: '}
                              {formatDateTime(row.expires_at)}
                            </div>
                          ) : row.last_used_at ? (
                            <div
                              className="keys-name-meta"
                              title={formatDateTime(row.last_used_at)}
                            >
                              {formatRelativeKeyTime(row.last_used_at, t)}
                            </div>
                          ) : null}
                        </td>
                        <td data-label={t('keys.group')}>
                          <button
                            type="button"
                            className="keys-group-trigger"
                            aria-haspopup="dialog"
                            aria-expanded={groupPicker?.row.id === row.id}
                            title={isZh ? '点击切换分组或配置自动容灾' : 'Click to switch group or configure fallback'}
                            disabled={switchingKeyId === row.id}
                            onClick={(e) => {
                              e.stopPropagation()
                              openGroupPickerMenu(row, e.currentTarget)
                            }}
                          >
                            {row.group ? (() => {
                              const liveGroup = groups.find((g) => g.id === row.group?.id)
                              return (
                                <PearlGroupBadge
                                  name={row.group.name}
                                  platform={row.group.platform}
                                  rateMultiplier={liveGroup?.rate_multiplier ?? row.group.rate_multiplier}
                                  userRateMultiplier={liveGroup?.user_rate_multiplier}
                                  alwaysShowRate
                                />
                              )
                            })() : (
                              <span style={{ color: 'var(--muted)', fontSize: 'var(--fs-sm)' }}>
                                {isZh ? '选择分组' : 'Select group'}
                              </span>
                            )}
                            {row.group_fallback_enabled ? (
                              <span
                                className="keys-auto-badge"
                                title={isZh ? '已开启自动故障转移' : 'Auto fallback enabled'}
                              >
                                <GitBranch size={11} aria-hidden="true" />
                                {isZh ? '自动' : 'Auto'}
                              </span>
                            ) : null}
                            {switchingKeyId === row.id ? (
                              <LoaderCircle size={13} className="pearl-payment-spinner" />
                            ) : (
                              <ChevronDown size={13} className="keys-group-chevron" />
                            )}
                          </button>
                        </td>
                        <td className="keys-nowrap keys-conc-col" data-label={t('keys.concurrencyAndQuota')}>
                          <div className="keys-conc-cell">
                            <span className="keys-conc-line">
                              <span className="keys-conc-k">{isZh ? '并发' : 'Conc'}</span>
                              <strong className={curConc > 0 ? 'is-live' : undefined}>
                                {curConc}
                                {maxConc > 0 ? ` / ${maxConc}` : ` / ${isZh ? '不限' : '∞'}`}
                              </strong>
                            </span>
                            <span className="keys-conc-line">
                              <span className="keys-conc-k">{t('keys.quota')}</span>
                              <strong>
                                {(row.quota ?? 0) > 0
                                  ? `$${(row.quota_used ?? 0).toFixed(2)} / $${row.quota!.toFixed(2)}`
                                  : isZh
                                    ? '无限制'
                                    : 'Unlimited'}
                              </strong>
                            </span>
                          </div>
                        </td>
                        <td className="keys-nowrap" data-label={t('keys.ipWhitelist')}>
                          <div className="keys-whitelist-cell">
                            {wlCount > 0 ? (
                              <button
                                type="button"
                                data-testid="key-ip-whitelist-protected"
                                className="keys-ip-trigger"
                                title={`${t('keys.ipWhitelist')}: ${row.ip_whitelist!.join(', ')}`}
                                onClick={() => openEditDialog(row)}
                              >
                                <UiBadge tone="success" mono>
                                  <ShieldCheck size={12} aria-hidden="true" />
                                  <span>{t('keys.ipWhitelistProtectedBadge', { count: wlCount })}</span>
                                </UiBadge>
                              </button>
                            ) : (
                              <button
                                type="button"
                                data-testid="key-ip-whitelist-risk"
                                className="keys-ip-trigger"
                                title={t('keys.ipWhitelistRiskTooltip')}
                                onClick={() => openEditDialog(row)}
                              >
                                <UiBadge tone="warning">
                                  <AlertTriangle size={12} aria-hidden="true" />
                                  <span>{t('keys.ipWhitelistRiskBadge')}</span>
                                </UiBadge>
                              </button>
                            )}
                            {row.last_used_ip ? (
                              <div className="keys-activity-ip-row">
                                <code className="keys-activity-ip">{row.last_used_ip}</code>
                                {canQuickWhitelistIp(row) ? (
                                  <button
                                    type="button"
                                    data-testid="key-quick-whitelist-ip"
                                    className="keys-quick-whitelist-btn"
                                    disabled={quickWhitelistingKeyId === row.id}
                                    title={t('keys.quickWhitelistTooltip', { ip: row.last_used_ip })}
                                    onClick={() => void quickWhitelistLastIp(row)}
                                  >
                                    {t('keys.quickWhitelistBtn')}
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td className="font-mono keys-nowrap" data-label={isZh ? '用量' : 'Usage'} style={{ fontSize: 'var(--fs-sm)' }}>
                          <div>
                            {isZh ? '今日 ' : 'Today '}${(st?.today_actual_cost ?? 0).toFixed(4)}
                          </div>
                          <div style={{ color: 'var(--muted)' }}>
                            {isZh ? '近30天 ' : '30d '}${(st?.total_actual_cost ?? 0).toFixed(4)}
                          </div>
                          <div className="keys-quota-caption keys-quota-compact">
                            <span>
                              {isZh ? '并发 ' : 'Conc '}
                              <strong style={curConc > 0 ? { color: 'var(--success)' } : undefined}>
                                {curConc}
                                {maxConc > 0 ? `/${maxConc}` : `/${isZh ? '不限' : '∞'}`}
                              </strong>
                            </span>
                            {(row.quota ?? 0) > 0 ? (
                              <span>
                                {' · '}
                                {t('keys.quota')} ${(row.quota_used ?? 0).toFixed(2)} / ${row.quota!.toFixed(2)}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="keys-nowrap" data-cell="status" data-label={t('common.status')}>
                          <UiBadge variant="dot" tone={isActive ? 'success' : 'neutral'}>
                            {isActive ? t('common.active') : t('common.inactive')}
                          </UiBadge>
                        </td>
                        <td className="keys-nowrap" data-cell="actions" data-label={t('common.actions')} style={{ textAlign: 'right' }}>
                          <div
                            className="b3-key-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!isSubsite ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                data-action="one-click-connect"
                                onClick={() => launchOneClickConnect(row)}
                              >
                                <Zap size={13} />
                                <span>{isZh ? '一键接入' : 'One-Click'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                data-action="connect-guide"
                                onClick={() => goToConnectGuide(row)}
                              >
                                <Compass size={13} />
                                <span>{isZh ? '接入向导' : 'Connect'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              data-action="edit"
                              onClick={() => openEditDialog(row)}
                            >
                              <Pencil size={12} />
                              <span>{t('common.edit')}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              data-action="usage"
                              title={isZh ? '查看用量' : 'Usage Details'}
                              onClick={() => setUsageTarget(row)}
                            >
                              <BarChart3 size={12} />
                              <span>{isZh ? '用量' : 'Usage'}</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              data-action="toggle-status"
                              onClick={() => void handleToggleStatus(row)}
                            >
                              <Power size={12} />
                              <span>{isActive ? t('keys.disable') : t('keys.enable')}</span>
                            </button>
                            <UiDropdownMenu
                              label={isZh ? '更多操作' : 'More actions'}
                              items={[
                                ...(!isSubsite
                                  ? [
                                      {
                                        id: 'connect',
                                        label: isZh ? '接入向导' : 'Connection Guide',
                                      } satisfies UiMenuItem,
                                    ]
                                  : []),
                                {
                                  id: 'ccs',
                                  label: isZh ? '导入 CC Switch' : 'Import CC Switch',
                                  separator: !isSubsite,
                                },
                                { id: 'magpie', label: isZh ? '导入 Magpie' : 'Import Magpie' },
                                {
                                  id: 'delete',
                                  label: t('common.delete'),
                                  danger: true,
                                  separator: true,
                                },
                              ]}
                              onSelect={(actionId) => {
                                if (actionId === 'connect') goToConnectGuide(row)
                                else if (actionId === 'ccs') launchCCSwitch(row)
                                else if (actionId === 'magpie') launchMagpie(row)
                                else if (actionId === 'delete') setDeleteTarget(row)
                              }}
                              trigger={
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  aria-label={isZh ? '更多操作' : 'More actions'}
                                  data-action="more"
                                >
                                  <MoreHorizontal size={15} />
                                </button>
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {(keysQuery.data?.total ?? 0) > pageSize && (
            <PearlPagination
              page={page}
              pageSize={pageSize}
              total={keysQuery.data?.total ?? 0}
              onPageChange={setPage}
              onPageSizeChange={(s) => {
                setPageSize(s)
                savePageSize(s)
                setPage(1)
              }}
            />
          )}
        </div>

        <UiBulkActionBar
          selectedCount={selectedIds.length}
          unitLabel={isZh ? '个密钥' : 'keys'}
          sticky
          clearLabel={isZh ? '清空' : 'Clear'}
          label={isZh ? '密钥批量操作' : 'Bulk key actions'}
          className="keys-floating-bulk-bar"
          onClear={() => setSelectedIds([])}
          actions={
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setBatchGroupId('')
                setBatchStatus('')
                setShowBatchEdit(true)
              }}
            >
              {isZh ? '批量编辑' : 'Batch Edit'}
            </button>
          }
        />
      </div>

      {/* 1:1 Platform-grouped KeyGroupMenu with 48h rate change, Auto fallback & wheel scroll */}
      <KeyGroupMenu
        open={Boolean(groupPicker)}
        anchorEl={groupPicker?.anchorEl ?? null}
        groups={groups}
        currentId={groupPicker?.row.group_id ?? null}
        automatic={Boolean(groupPicker?.row.group_fallback_enabled)}
        busy={switchingKeyId !== null}
        loading={groupsQuery.isLoading}
        error={groupsQuery.isError}
        onRetry={() => void groupsQuery.refetch()}
        onClose={() => setGroupPicker(null)}
        onSelect={(groupId) => {
          if (groupPicker) void handleQuickSwitchGroup(groupPicker.row, groupId)
        }}
        onOpenAutomatic={() => {
          if (groupPicker) openAutoFallbackDialog(groupPicker.row)
        }}
      />

      {/* Automatic Group Fallback Dialog */}
      <UiDialog
        open={Boolean(autoFallbackTarget)}
        onOpenChange={(open) => {
          if (!open && !submitting) setAutoFallbackTarget(null)
        }}
        preventClose={submitting}
        className="pearl-dialog-top"
        title={isZh ? '自动分组 / 故障转移' : 'Automatic Group Fallback'}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setAutoFallbackTarget(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="keys-fallback-form"
              className="btn btn-primary"
              disabled={submitting || fallbackInvalid}
            >
              {submitting ? <LoaderCircle size={14} className="pearl-payment-spinner" /> : null}
              <span>{submitting ? t('common.saving') : t('common.save')}</span>
            </button>
          </div>
        }
      >
        {autoFallbackTarget ? (
          <form id="keys-fallback-form" onSubmit={(e) => void handleSaveAutoFallback(e)} className="b3-stack">
            <label className="keys-fallback-toggle">
              <input
                type="checkbox"
                checked={autoFallbackEnabled}
                onChange={(e) => setAutoFallbackEnabled(e.target.checked)}
              />
              <div>
                <strong>{isZh ? '启用同平台自动故障转移' : 'Enable automatic fallback'}</strong>
                <p>
                  {isZh
                    ? '主分组不可用或触发限流时，按顺序自动切换至以下备用分组。'
                    : 'Automatically fall back to selected same-platform groups when the primary group is unavailable.'}
                </p>
              </div>
            </label>

            {autoFallbackEnabled ? (
              <div className="b3-field">
                <label>{isZh ? '可选同平台备用分组' : 'Fallback groups (same platform)'}</label>
                {fallbackCandidates.length === 0 ? (
                  <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', margin: 0 }}>
                    {isZh
                      ? '请先为该密钥绑定一个主分组，或当前平台暂无其他备用分组。'
                      : 'Bind a primary group first, or no other groups exist on this platform.'}
                  </p>
                ) : (
                  <div className="keys-fallback-list">
                    {fallbackCandidates.map((g) => {
                      const checked = autoFallbackIds.includes(g.id)
                      return (
                        <label key={g.id} className={`keys-fallback-item${checked ? ' is-checked' : ''}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setAutoFallbackIds((prev) =>
                                e.target.checked ? [...prev, g.id] : prev.filter((id) => id !== g.id),
                              )
                            }
                          />
                          <PearlGroupBadge
                            name={g.name}
                            platform={g.platform}
                            rateMultiplier={g.rate_multiplier}
                            userRateMultiplier={g.user_rate_multiplier}
                            alwaysShowRate
                          />
                        </label>
                      )
                    })}
                  </div>
                )}
                {fallbackInvalid ? (
                  <p
                    className="pearl-callout pearl-callout--warning"
                    role="alert"
                    style={{ padding: '8px 12px', fontSize: 'var(--fs-sm)', margin: '8px 0 0' }}
                  >
                    {isZh
                      ? '开启自动故障转移时，请至少选择 1 个备用分组。'
                      : 'Select at least 1 fallback group when automatic fallback is enabled.'}
                  </p>
                ) : null}
              </div>
            ) : null}
          </form>
        ) : null}
      </UiDialog>

      {/* Create Key Drawer */}
      <UiDrawer
        open={showCreate}
        side="right"
        preventClose={submitting}
        onOpenChange={(open) => {
          if (!open && !submitting) {
            setShowCreate(false)
            setCreatedKey(null)
          }
        }}
        title={
          createdKey
            ? isZh
              ? '密钥已创建'
              : 'API Key Created'
            : t('keys.createKey')
        }
        footer={
          createdKey ? (
            <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowCreate(false)
                  setCreatedKey(null)
                }}
              >
                {isZh ? '完成' : 'Done'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = createdKey
                  setShowCreate(false)
                  setCreatedKey(null)
                  goToConnectGuide(target)
                }}
              >
                <Compass size={14} aria-hidden="true" />
                <span>{isZh ? '去接入' : 'Connect Now'}</span>
              </button>
            </div>
          ) : (
            <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => setShowCreate(false)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                form="keys-create-form"
                className="btn btn-primary"
                disabled={submitting || !formName.trim()}
              >
                {submitting ? <LoaderCircle size={14} className="pearl-payment-spinner" /> : null}
                <span>{submitting ? t('common.saving') : t('common.create')}</span>
              </button>
            </div>
          )
        }
      >
        {createdKey ? (
          <div className="b3-stack">
            <div className="pearl-callout pearl-callout--success b3-stack" role="status" style={{ padding: 14, gap: 10 }}>
              <div className="b3-row" style={{ gap: 8 }}>
                <Check size={16} aria-hidden="true" />
                <strong>
                  {isZh ? `密钥「${createdKey.name}」创建成功` : `Key "${createdKey.name}" created`}
                </strong>
              </div>
              <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>
                {isZh
                  ? '请立即复制完整 API 密钥并妥善保管，随后可点击下方「去接入」完成客户端配置。'
                  : 'Copy your API key now and store it safely, then use Connect Now to configure your client.'}
              </p>
              <div
                className="b3-between"
                style={{
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-control, 8px)',
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                <code
                  className="font-mono"
                  style={{ fontSize: 'var(--fs-sm)', color: 'var(--text)', overflowWrap: 'anywhere' }}
                >
                  {createdKey.key}
                </code>
                <CopyActionButton
                  text={createdKey.key}
                  label={t('common.copy')}
                  copiedLabel={t('keys.copied')}
                  className="btn btn-secondary btn-sm"
                  iconSize={13}
                />
              </div>
            </div>
          </div>
        ) : (
          <form id="keys-create-form" onSubmit={(e) => void handleCreateSubmit(e)} className="b3-stack">
            <div className="b3-field">
              <label htmlFor="keys-create-name">{t('keys.nameLabel')} *</label>
              <input
                id="keys-create-name"
                type="text"
                required
                className="input"
                value={formName}
                disabled={submitting}
                onChange={(e) => setFormName(e.target.value)}
                placeholder={t('keys.namePlaceholder')}
              />
            </div>
            <div className="b3-field">
              <label>{t('keys.groupLabel')}</label>
              <PearlSelect
                value={formGroupId}
                ariaLabel={t('keys.groupLabel')}
                disabled={submitting}
                style={{ width: '100%' }}
                options={[
                  { value: '', label: isZh ? '不绑定分组' : 'No group' },
                  ...groups.map((g) => ({
                    value: String(g.id),
                    label: g.name,
                    badge: `${g.rate_multiplier ?? 1}×`,
                  })),
                ]}
                onChange={(val) => setFormGroupId(val)}
              />
            </div>
            <div className="b3-grid-2">
              <div className="b3-field">
                <label htmlFor="keys-create-quota">{isZh ? '额度上限 (USD, 0=不限)' : 'Quota USD (0=unlimited)'}</label>
                <input
                  id="keys-create-quota"
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={formQuota}
                  disabled={submitting}
                  onChange={(e) => setFormQuota(e.target.value)}
                />
              </div>
              <div className="b3-field">
                <label htmlFor="keys-create-expires">{isZh ? '有效期 (天, 留空永久)' : 'Expires in days'}</label>
                <input
                  id="keys-create-expires"
                  type="number"
                  min="1"
                  className="input"
                  value={formExpiresDays}
                  disabled={submitting}
                  onChange={(e) => setFormExpiresDays(e.target.value)}
                />
              </div>
            </div>
            <div className="b3-grid-2">
              <div className="b3-field">
                <label htmlFor="keys-create-conc">{isZh ? '单 Key 并发上限' : 'Max concurrency'}</label>
                <input
                  id="keys-create-conc"
                  type="number"
                  min="0"
                  className="input"
                  value={formMaxConc}
                  disabled={submitting}
                  onChange={(e) => setFormMaxConc(e.target.value)}
                />
              </div>
              <div className="b3-field">
                <label htmlFor="keys-create-custom">{isZh ? '自定义密钥 (可选)' : 'Custom key (optional)'}</label>
                <input
                  id="keys-create-custom"
                  type="text"
                  className="input font-mono"
                  value={formCustomKey}
                  disabled={submitting}
                  onChange={(e) => setFormCustomKey(e.target.value)}
                />
              </div>
            </div>
            <div className="b3-field">
              <label htmlFor="keys-create-ip">{isZh ? 'IP 白名单 (每行一个)' : 'IP Whitelist (one per line)'}</label>
              <textarea
                id="keys-create-ip"
                rows={2}
                className="input"
                value={formIpWhitelist}
                disabled={submitting}
                onChange={(e) => setFormIpWhitelist(e.target.value)}
              />
            </div>
          </form>
        )}
      </UiDrawer>

      {/* Edit Key Drawer */}
      <UiDrawer
        open={Boolean(editTarget)}
        side="right"
        preventClose={submitting}
        onOpenChange={(open) => {
          if (!open && !submitting) setEditTarget(null)
        }}
        title={t('keys.editKey')}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setEditTarget(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="keys-edit-form"
              className="btn btn-primary"
              disabled={submitting || !formName.trim()}
            >
              {submitting ? <LoaderCircle size={14} className="pearl-payment-spinner" /> : null}
              <span>{submitting ? t('common.saving') : t('common.save')}</span>
            </button>
          </div>
        }
      >
        <form id="keys-edit-form" onSubmit={(e) => void handleEditSubmit(e)} className="b3-stack">
          <div className="b3-field">
            <label htmlFor="keys-edit-name">{t('keys.nameLabel')} *</label>
            <input
              id="keys-edit-name"
              type="text"
              required
              className="input"
              value={formName}
              disabled={submitting}
              onChange={(e) => setFormName(e.target.value)}
            />
          </div>
          <div className="b3-field">
            <label>{t('keys.groupLabel')}</label>
            <PearlSelect
              value={formGroupId}
              ariaLabel={t('keys.groupLabel')}
              disabled={submitting}
              style={{ width: '100%' }}
              options={[
                { value: '', label: isZh ? '不绑定分组' : 'No group' },
                ...groups.map((g) => ({
                  value: String(g.id),
                  label: g.name,
                  badge: `${g.rate_multiplier ?? 1}×`,
                })),
              ]}
              onChange={(val) => setFormGroupId(val)}
            />
          </div>
          <div className="b3-grid-2">
            <div className="b3-field">
              <label htmlFor="keys-edit-quota">{isZh ? '额度上限 (USD)' : 'Quota USD'}</label>
              <input
                id="keys-edit-quota"
                type="number"
                step="0.01"
                min="0"
                className="input"
                value={formQuota}
                disabled={submitting}
                onChange={(e) => setFormQuota(e.target.value)}
              />
            </div>
            <div className="b3-field">
              <label htmlFor="keys-edit-conc">{isZh ? '单 Key 并发上限' : 'Max concurrency'}</label>
              <input
                id="keys-edit-conc"
                type="number"
                min="0"
                className="input"
                value={formMaxConc}
                disabled={submitting}
                onChange={(e) => setFormMaxConc(e.target.value)}
              />
            </div>
          </div>
          <div className="b3-field">
            <label htmlFor="keys-edit-ip">{isZh ? 'IP 白名单 (每行一个)' : 'IP Whitelist'}</label>
            <textarea
              id="keys-edit-ip"
              rows={2}
              className="input"
              value={formIpWhitelist}
              disabled={submitting}
              onChange={(e) => setFormIpWhitelist(e.target.value)}
            />
          </div>
        </form>
      </UiDrawer>

      {/* Batch Edit Dialog */}
      <UiDialog
        open={showBatchEdit}
        preventClose={submitting}
        className="pearl-dialog-top"
        onOpenChange={(open) => {
          if (!open && !submitting) {
            setShowBatchEdit(false)
            setBatchGroupId('')
            setBatchStatus('')
          }
        }}
        title={isZh ? `批量编辑 ${selectedIds.length} 个密钥` : `Batch edit ${selectedIds.length} keys`}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => {
                setShowBatchEdit(false)
                setBatchGroupId('')
                setBatchStatus('')
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="keys-batch-edit-form"
              className="btn btn-primary"
              disabled={submitting || (!batchGroupId && !batchStatus)}
            >
              {submitting ? <LoaderCircle size={14} className="pearl-payment-spinner" /> : null}
              <span>{submitting ? t('common.saving') : t('common.save')}</span>
            </button>
          </div>
        }
      >
        <form id="keys-batch-edit-form" onSubmit={(e) => void handleBatchUpdate(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '统一修改分组 (留空不变)' : 'Change group (optional)'}</label>
            <PearlSelect
              value={batchGroupId}
              ariaLabel={isZh ? '统一修改分组' : 'Change group'}
              disabled={submitting}
              style={{ width: '100%' }}
              options={[
                { value: '', label: isZh ? '保持原分组' : 'Keep current' },
                ...groups.map((g) => ({ value: String(g.id), label: g.name })),
              ]}
              onChange={(val) => setBatchGroupId(val)}
            />
          </div>
          <div className="b3-field">
            <label>{isZh ? '统一修改状态 (留空不变)' : 'Change status (optional)'}</label>
            <PearlSelect
              value={batchStatus}
              ariaLabel={isZh ? '统一修改状态' : 'Change status'}
              disabled={submitting}
              style={{ width: '100%' }}
              options={[
                { value: '', label: isZh ? '保持原状态' : 'Keep current' },
                { value: 'active', label: t('common.active') },
                { value: 'inactive', label: t('common.inactive') },
              ]}
              onChange={(val) => setBatchStatus(val as '' | 'active' | 'inactive')}
            />
          </div>
        </form>
      </UiDialog>

      {/* Delete Confirm Dialog */}
      <UiDialog
        open={Boolean(deleteTarget)}
        preventClose={submitting}
        onOpenChange={(open) => {
          if (!open && !submitting) setDeleteTarget(null)
        }}
        title={t('keys.deleteKey')}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setDeleteTarget(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={submitting}
              onClick={() => void handleDeleteConfirm()}
            >
              {submitting ? <LoaderCircle size={14} className="pearl-payment-spinner" /> : null}
              <span>{submitting ? t('common.processing') : t('common.delete')}</span>
            </button>
          </div>
        }
      >
        <p style={{ fontSize: 'var(--fs-body)', margin: 0 }}>
          {isZh
            ? `确定要删除密钥「${deleteTarget?.name || ''}」吗？此操作不可撤销。`
            : `Delete key "${deleteTarget?.name || ''}"? This cannot be undone.`}
        </p>
      </UiDialog>

      {/* Daily Usage Drawer with [ / ] record stepping */}
      <UiDrawer
        open={Boolean(usageTarget)}
        side="right"
        onOpenChange={(open) => !open && setUsageTarget(null)}
        title={usageTarget?.name || (isZh ? '每日用量' : 'Daily Usage')}
        description={isZh ? '近 30 天每日用量' : '30-Day Daily Usage'}
        headerActions={
          usageTarget ? (
            <CopyActionButton
              text={usageTarget.key}
              label={t('common.copy')}
              copiedLabel={t('keys.copied')}
              ariaLabel={isZh ? '复制 API 密钥' : 'Copy API key'}
              className="btn btn-ghost btn-sm"
              iconSize={13}
            />
          ) : undefined
        }
        pager={
          usageTargetIndex >= 0
            ? {
                current: usageTargetIndex + 1,
                total: items.length,
                prevLabel: isZh ? '上一个' : 'Prev',
                nextLabel: isZh ? '下一个' : 'Next',
              }
            : undefined
        }
        onPrev={() => {
          if (usageTargetIndex > 0) setUsageTarget(items[usageTargetIndex - 1])
        }}
        onNext={() => {
          if (usageTargetIndex >= 0 && usageTargetIndex < items.length - 1) {
            setUsageTarget(items[usageTargetIndex + 1])
          }
        }}
      >
        {usageTarget ? (
          <div className="b3-stack">
            <div className="b3-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <code className="font-mono keys-secret-code">{maskApiKey(usageTarget.key)}</code>
              <UiBadge variant="dot" tone={usageTarget.status === 'active' ? 'success' : 'neutral'}>
                {usageTarget.status === 'active' ? t('common.active') : t('common.inactive')}
              </UiBadge>
            </div>
            {dailyUsageQuery.isLoading ? (
              <UiSkeleton variant="table" rows={6} columns={4} label={t('common.loading')} />
            ) : dailyUsageQuery.isError ? (
              <div className="workspace-error" role="alert">
                <span>{t('workspace.loadFailed')}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={dailyUsageQuery.isFetching}
                  onClick={() => void dailyUsageQuery.refetch()}
                >
                  {t('workspace.retry')}
                </button>
              </div>
            ) : (dailyUsageQuery.data?.items ?? []).length === 0 ? (
              <p style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>
                {isZh ? '近30天暂无用量记录' : 'No usage in the last 30 days'}
              </p>
            ) : (
              <div className="b3-table-wrap">
                <table className="b3-table">
                  <thead>
                    <tr>
                      <th>{isZh ? '日期' : 'Date'}</th>
                      <th>{isZh ? '请求数' : 'Reqs'}</th>
                      <th>Tokens</th>
                      <th>{isZh ? '实扣' : 'Cost'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dailyUsageQuery.data?.items ?? []).map((pt) => (
                      <tr key={pt.date}>
                        <td className="font-mono" data-cell="primary" data-label={isZh ? '日期' : 'Date'}>
                          {pt.date}
                        </td>
                        <td className="font-mono" data-label={isZh ? '请求数' : 'Reqs'}>
                          {pt.requests.toLocaleString()}
                        </td>
                        <td className="font-mono" data-label="Tokens">
                          {pt.total_tokens.toLocaleString()}
                        </td>
                        <td className="font-mono" data-label={isZh ? '实扣' : 'Cost'}>
                          ${pt.actual_cost.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </UiDrawer>
    </PearlAccountPage>
  )
}

export function KeysPage() {
  return (
    <PearlWorkspaceShell>
      <KeysContent />
    </PearlWorkspaceShell>
  )
}
