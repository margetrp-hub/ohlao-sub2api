import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Plus, Trash2 } from 'lucide-react'
import { UiBadge, UiDialog, UiSegmentedControl, UiSelect, UiSwitch, useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import {
  subsiteAdminDomain,
  type SelfOperatedFundingMode,
  type SubsiteGroupConfigView,
  type SubsitePricingMode,
  type SubsiteSelfOperatedAccountItem,
  type SubsiteSelfOperatedGroupItem,
} from '@/api/domains/subsiteAdmin'
import {
  SubsiteWorkspaceShell,
  extractErrorText,
  useSubsiteWorkspace,
} from './SubsiteWorkspaceShell'

type ChannelsSubTab = 'distribution' | 'selfGroups' | 'selfAccounts'

const SELF_OPERATED_PLATFORMS = ['anthropic', 'openai', 'gemini', 'antigravity', 'grok'] as const
const SELF_OPERATED_TYPES = ['apikey', 'upstream', 'oauth', 'setup-token', 'bedrock'] as const

function ownerPlatformLabel(raw: string): string {
  const key = (raw || '').trim().toLowerCase()
  const labels: Record<string, string> = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    gemini: 'Gemini',
    grok: 'Grok',
    deepseek: 'DeepSeek',
    kimi: 'Kimi',
    zhipu: 'Zhipu',
    minimax: 'MiniMax',
    antigravity: 'Antigravity',
  }
  return labels[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Other')
}

function accountTypeLabel(type: string): string {
  const map: Record<string, string> = {
    apikey: 'API Key',
    upstream: 'Upstream',
    oauth: 'OAuth',
    'setup-token': 'Setup Token',
    bedrock: 'Bedrock',
  }
  return map[type] || type
}

function normalizePricingMode(mode?: string): SubsitePricingMode {
  if (mode === 'markup_percent' || mode === 'markup_delta') return mode
  return 'fixed'
}

function quantizeRate(val: number): number {
  return Math.round(val * 10000) / 10000
}

function previewEffectiveRate(grp: SubsiteGroupConfigView): number {
  const floor = Number(grp.platform_base_rate) || 0
  const mode = normalizePricingMode(grp.pricing_mode)
  if (mode === 'markup_percent') {
    const pct = Number(grp.markup_value)
    if (!Number.isFinite(pct) || pct < 0 || pct > 10000) return Number.NaN
    return quantizeRate(floor * (1 + pct / 100))
  }
  if (mode === 'markup_delta') {
    const delta = Number(grp.markup_value)
    if (!Number.isFinite(delta) || delta < 0) return Number.NaN
    return quantizeRate(floor + delta)
  }
  return Number(grp.rate_multiplier)
}

function isGroupRateInvalid(grp: SubsiteGroupConfigView): boolean {
  const val = previewEffectiveRate(grp)
  const min = Number(grp.platform_base_rate)
  const max = Number(grp.max_allowed_rate)
  if (!Number.isFinite(val) || val <= 0) return true
  if (val + 1e-9 < min) return true
  if (max > 0 && val - 1e-9 > max) return true
  return false
}

interface GroupSnap {
  enabled: boolean
  display_name: string
  description: string
  pricing_mode: SubsitePricingMode
  markup_value: number
  rate_multiplier: number
  sort_order: number
}

function SubsiteChannelsContent({
  registerRefresh,
}: {
  registerRefresh: (fn: () => Promise<void>) => void
}) {
  const { t, locale } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const { overview, selfOperatedOverview, isReadOnly, loadOverview, setOverviewDirect } =
    useSubsiteWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get('tab')
  const initialTab: ChannelsSubTab =
    rawTab === 'selfGroups' || rawTab === 'selfAccounts' ? rawTab : 'distribution'
  const [subTab, setSubTab] = useState<ChannelsSubTab>(initialTab)
  const [tabLoading, setTabLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Distribution groups (L1)
  const [ownerGroups, setOwnerGroups] = useState<SubsiteGroupConfigView[]>([])
  const [ownerGroupsSnap, setOwnerGroupsSnap] = useState<Record<number, GroupSnap>>({})
  const [platformFilter, setPlatformFilter] = useState('all')
  const [groupSearch, setGroupSearch] = useState('')
  const [bulkPricingMode, setBulkPricingMode] = useState<SubsitePricingMode>('markup_percent')
  const [bulkMarkupValue, setBulkMarkupValue] = useState<number>(15)
  const [autoFollowSaving, setAutoFollowSaving] = useState(false)
  const [rateHintsSaving, setRateHintsSaving] = useState(false)
  const [autoSyncSaving, setAutoSyncSaving] = useState(false)
  const [autoSyncForm, setAutoSyncForm] = useState<{
    enabled: boolean
    pricing_mode: SubsitePricingMode
    markup_value: number
    apply_existing: boolean
  }>({
    enabled: false,
    pricing_mode: 'markup_percent',
    markup_value: 0,
    apply_existing: false,
  })
  const [pendingTabSwitch, setPendingTabSwitch] = useState<ChannelsSubTab | null>(null)

  // Self-operated groups & accounts
  const [selfGroups, setSelfGroups] = useState<SubsiteSelfOperatedGroupItem[]>([])
  const [selfAccounts, setSelfAccounts] = useState<SubsiteSelfOperatedAccountItem[]>([])
  const [accSearch, setAccSearch] = useState('')
  const [accPlatform, setAccPlatform] = useState('')

  // Self-operated group dialog
  const [groupDialogOpen, setGroupDialogOpen] = useState(false)
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null)
  const [origFundingMode, setOrigFundingMode] = useState<SelfOperatedFundingMode>('balance_only')
  const [fundingFlipOpen, setFundingFlipOpen] = useState(false)
  const [groupForm, setGroupForm] = useState({
    name: '',
    description: '',
    platform: 'anthropic',
    rate_multiplier: 1,
    search_price_per_1k: '',
    self_operated_funding_mode: 'balance_only' as SelfOperatedFundingMode,
    status: 'active',
  })
  const [pendingDeleteGroup, setPendingDeleteGroup] =
    useState<SubsiteSelfOperatedGroupItem | null>(null)

  // Bind accounts dialog
  const [bindDialogOpen, setBindDialogOpen] = useState(false)
  const [bindingGroup, setBindingGroup] = useState<SubsiteSelfOperatedGroupItem | null>(null)
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[]>([])

  // Self-operated account dialog
  const [accountDialogOpen, setAccountDialogOpen] = useState(false)
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null)
  const [originalBaseUrl, setOriginalBaseUrl] = useState('')
  const [accountForm, setAccountForm] = useState({
    name: '',
    platform: 'anthropic',
    type: 'apikey',
    status: 'active',
    schedulable: true,
    priority: 10,
    concurrency: 5,
    rate_multiplier: 1,
    notes: '',
    base_url: '',
    api_key: '',
    access_token: '',
    refresh_token: '',
    session_key: '',
    region: 'us-east-1',
    auth_mode: 'aksk',
    access_key_id: '',
    secret_access_key: '',
  })
  const [pendingDeleteAccount, setPendingDeleteAccount] =
    useState<SubsiteSelfOperatedAccountItem | null>(null)

  // Sync auto-sync rule from overview
  useEffect(() => {
    const rule = overview?.subsite?.group_auto_sync_rule
    if (!rule) return
    setAutoSyncForm((prev) => ({
      ...prev,
      enabled: Boolean(rule.enabled),
      pricing_mode: normalizePricingMode(rule.pricing_mode),
      markup_value: Number(rule.markup_value ?? 0),
    }))
  }, [overview?.subsite?.group_auto_sync_rule])

  const applyGroupsList = useCallback((list: SubsiteGroupConfigView[]) => {
    const normalized = (list || []).map((g) => ({
      ...g,
      pricing_mode: normalizePricingMode(g.pricing_mode),
      markup_value: Number(g.markup_value ?? 0),
    }))
    setOwnerGroups(normalized)
    const snap: Record<number, GroupSnap> = {}
    for (const g of normalized) {
      snap[g.group_id] = {
        enabled: g.enabled,
        display_name: g.display_name,
        description: g.description,
        pricing_mode: normalizePricingMode(g.pricing_mode),
        markup_value: Number(g.markup_value ?? 0),
        rate_multiplier: g.rate_multiplier,
        sort_order: g.sort_order,
      }
    }
    setOwnerGroupsSnap(snap)
  }, [])

  const loadDistributionGroups = useCallback(async () => {
    applyGroupsList(await subsiteAdminDomain.listGroups())
  }, [applyGroupsList])

  const loadSelfGroups = useCallback(async () => {
    setSelfGroups((await subsiteAdminDomain.listSelfOperatedGroups()) || [])
  }, [])

  const loadSelfAccounts = useCallback(
    async (overrideSearch?: string, overridePlatform?: string) => {
      const res = await subsiteAdminDomain.listSelfOperatedAccounts({
        page: 1,
        page_size: 100,
        platform: overridePlatform !== undefined ? overridePlatform : accPlatform,
        search: (overrideSearch !== undefined ? overrideSearch : accSearch).trim(),
      })
      setSelfAccounts(res.items || [])
    },
    [accPlatform, accSearch],
  )

  const loadTabData = useCallback(
    async (tab: ChannelsSubTab) => {
      setTabLoading(true)
      try {
        if (tab === 'distribution') {
          await loadDistributionGroups()
        } else if (tab === 'selfGroups') {
          await Promise.all([loadSelfGroups(), loadSelfAccounts()])
        } else {
          await loadSelfAccounts()
        }
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, isZh ? '加载通道数据失败' : 'Failed to load channel data'),
        })
      } finally {
        setTabLoading(false)
      }
    },
    [isZh, loadDistributionGroups, loadSelfAccounts, loadSelfGroups, toast],
  )

  const bootedRef = useRef(false)
  useEffect(() => {
    if (!overview || bootedRef.current) return
    bootedRef.current = true
    void loadTabData(subTab)
  }, [loadTabData, overview, subTab])

  useEffect(() => {
    registerRefresh(async () => {
      const data = await loadOverview(true)
      if (data) await loadTabData(subTab)
    })
  }, [loadOverview, loadTabData, registerRefresh, subTab])

  const platformStats = useMemo(() => {
    const map = new Map<string, { platform: string; label: string; total: number; enabled: number }>()
    for (const g of ownerGroups) {
      const key = (g.platform || '').trim().toLowerCase() || 'other'
      let entry = map.get(key)
      if (!entry) {
        entry = { platform: key, label: ownerPlatformLabel(key), total: 0, enabled: 0 }
        map.set(key, entry)
      }
      entry.total += 1
      if (g.enabled) entry.enabled += 1
    }
    return Array.from(map.values()).sort((a, b) => a.platform.localeCompare(b.platform))
  }, [ownerGroups])

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase()
    return ownerGroups.filter((g) => {
      const p = (g.platform || '').trim().toLowerCase() || 'other'
      if (platformFilter !== 'all' && p !== platformFilter) return false
      if (!q) return true
      return (
        g.group_name.toLowerCase().includes(q) ||
        g.display_name.toLowerCase().includes(q) ||
        p.includes(q)
      )
    })
  }, [groupSearch, ownerGroups, platformFilter])

  const dirtyGroups = useMemo(
    () =>
      ownerGroups.filter((g) => {
        const orig = ownerGroupsSnap[g.group_id]
        if (!orig) return false
        return (
          g.enabled !== orig.enabled ||
          g.display_name !== orig.display_name ||
          g.description !== orig.description ||
          normalizePricingMode(g.pricing_mode) !== orig.pricing_mode ||
          Number(g.markup_value ?? 0) !== orig.markup_value ||
          g.rate_multiplier !== orig.rate_multiplier ||
          g.sort_order !== orig.sort_order
        )
      }),
    [ownerGroups, ownerGroupsSnap],
  )

  const selfOperatedDisabled = !selfOperatedOverview?.self_operated_enabled
  const groupQuotaFull = Boolean(
    selfOperatedOverview && selfGroups.length >= selfOperatedOverview.max_groups,
  )
  const accountQuotaFull = Boolean(
    selfOperatedOverview && selfAccounts.length >= selfOperatedOverview.max_accounts,
  )

  const searchPriceError = useMemo(() => {
    const raw = groupForm.search_price_per_1k.trim()
    if (!raw) return ''
    const parsed = Number(raw)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999999) {
      return t('subsite.workspace.selfOperated.searchPriceInvalid')
    }
    return ''
  }, [groupForm.search_price_per_1k, t])

  const samePlatformAccounts = useMemo(() => {
    if (!bindingGroup) return []
    return selfAccounts.filter((a) => a.platform === bindingGroup.platform)
  }, [bindingGroup, selfAccounts])

  const fundingModeLabel = (mode: SelfOperatedFundingMode | string) =>
    mode === 'bonus_only'
      ? t('subsite.workspace.selfOperated.modeBonusOnly')
      : t('subsite.workspace.selfOperated.modeBalanceOnly')

  const switchTabImmediate = (tab: ChannelsSubTab) => {
    setSubTab(tab)
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    setSearchParams(next, { replace: true })
    void loadTabData(tab)
  }

  const requestSwitchTab = (tab: ChannelsSubTab) => {
    if (tab === subTab) return
    if (subTab === 'distribution' && dirtyGroups.length > 0) {
      setPendingTabSwitch(tab)
      return
    }
    switchTabImmediate(tab)
  }

  const updateGroupField = (
    groupId: number,
    updater: (grp: SubsiteGroupConfigView) => SubsiteGroupConfigView,
  ) => {
    setOwnerGroups((prev) => prev.map((g) => (g.group_id === groupId ? updater(g) : g)))
  }

  const handleGroupModeChange = (grp: SubsiteGroupConfigView, nextModeRaw: string) => {
    const mode = normalizePricingMode(nextModeRaw)
    const floor = Number(grp.platform_base_rate) || 0
    const cur = Number(grp.rate_multiplier) || floor
    updateGroupField(grp.group_id, (item) => {
      if (mode === 'markup_percent') {
        const pct = floor > 0 && cur > floor ? Math.round(((cur - floor) / floor) * 10000) / 100 : 0
        const nextItem = { ...item, pricing_mode: mode, markup_value: Math.max(0, pct) }
        const eff = previewEffectiveRate(nextItem)
        return Number.isFinite(eff) && eff > 0 ? { ...nextItem, rate_multiplier: eff } : nextItem
      }
      if (mode === 'markup_delta') {
        const delta = cur > floor ? quantizeRate(cur - floor) : 0
        const nextItem = { ...item, pricing_mode: mode, markup_value: Math.max(0, delta) }
        const eff = previewEffectiveRate(nextItem)
        return Number.isFinite(eff) && eff > 0 ? { ...nextItem, rate_multiplier: eff } : nextItem
      }
      return {
        ...item,
        pricing_mode: 'fixed',
        markup_value: 0,
        rate_multiplier: Number.isFinite(cur) && cur > 0 ? cur : floor,
      }
    })
  }

  const handleGroupMarkupChange = (grp: SubsiteGroupConfigView, val: number) => {
    updateGroupField(grp.group_id, (item) => {
      const nextItem = { ...item, markup_value: val }
      const eff = previewEffectiveRate(nextItem)
      return Number.isFinite(eff) && eff > 0 ? { ...nextItem, rate_multiplier: eff } : nextItem
    })
  }

  const applyBulkPricing = () => {
    if (!filteredGroups.length || isReadOnly) return
    const rawVal = Number(bulkMarkupValue)
    if (bulkPricingMode !== 'fixed' && (!Number.isFinite(rawVal) || rawVal < 0)) return
    const targetIds = new Set(filteredGroups.map((g) => g.group_id))
    setOwnerGroups((prev) =>
      prev.map((g) => {
        if (!targetIds.has(g.group_id)) return g
        if (bulkPricingMode === 'fixed') {
          const eff = previewEffectiveRate(g)
          return {
            ...g,
            pricing_mode: 'fixed',
            markup_value: 0,
            rate_multiplier: Number.isFinite(eff) && eff > 0 ? eff : g.platform_base_rate,
          }
        }
        const next = { ...g, pricing_mode: bulkPricingMode, markup_value: rawVal }
        const eff = previewEffectiveRate(next)
        return Number.isFinite(eff) && eff > 0 ? { ...next, rate_multiplier: eff } : next
      }),
    )
    toast.notify({
      tone: 'success',
      title: t('subsite.workspace.groups.batchPricingApplied', { count: filteredGroups.length }),
    })
  }

  const saveSingleGroup = async (grp: SubsiteGroupConfigView) => {
    if (isGroupRateInvalid(grp)) {
      toast.notify({
        tone: 'danger',
        title: t('subsite.workspace.groups.rateOutOfRangeNamed', {
          name: grp.display_name || grp.group_name,
          min: grp.platform_base_rate,
          max: grp.max_allowed_rate,
        }),
      })
      return
    }
    setSaving(true)
    try {
      const mode = normalizePricingMode(grp.pricing_mode)
      await subsiteAdminDomain.upsertGroup(grp.group_id, {
        enabled: grp.enabled,
        display_name: grp.display_name,
        description: grp.description,
        pricing_mode: mode,
        markup_value: mode === 'fixed' ? 0 : Number(grp.markup_value ?? 0),
        rate_multiplier: previewEffectiveRate(grp),
        sort_order: grp.sort_order,
      })
      toast.notify({ tone: 'success', title: t('subsite.workspace.groups.saveSuccess') })
      await loadDistributionGroups()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, isZh ? '保存分组定价失败' : 'Failed to save group pricing'),
      })
    } finally {
      setSaving(false)
    }
  }

  const batchUpsertTargets = async (targets: SubsiteGroupConfigView[], forcedEnabled?: boolean) => {
    if (!targets.length || isReadOnly) return
    const invalid = targets.find(isGroupRateInvalid)
    if (invalid) {
      toast.notify({
        tone: 'danger',
        title: t('subsite.workspace.groups.rateOutOfRangeNamed', {
          name: invalid.display_name || invalid.group_name,
          min: invalid.platform_base_rate,
          max: invalid.max_allowed_rate,
        }),
      })
      return
    }
    setSaving(true)
    try {
      const updated = await subsiteAdminDomain.batchUpsertGroups(
        targets.map((grp) => {
          const mode = normalizePricingMode(grp.pricing_mode)
          return {
            group_id: grp.group_id,
            enabled: forcedEnabled !== undefined ? forcedEnabled : grp.enabled,
            display_name: grp.display_name,
            description: grp.description,
            pricing_mode: mode,
            markup_value: mode === 'fixed' ? 0 : Number(grp.markup_value ?? 0),
            rate_multiplier: previewEffectiveRate(grp),
            sort_order: grp.sort_order,
          }
        }),
      )
      applyGroupsList(updated)
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.groups.batchSaved', { count: targets.length }),
      })
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, isZh ? '批量保存失败' : 'Failed to batch save groups'),
      })
    } finally {
      setSaving(false)
    }
  }

  const toggleAutoFollow = async (enabled: boolean, skipUndo = false) => {
    if (isReadOnly || autoFollowSaving || !overview) return
    const prev = Boolean(overview.subsite.auto_follow_main_price_increase)
    setOverviewDirect((o) =>
      o ? { ...o, subsite: { ...o.subsite, auto_follow_main_price_increase: enabled } } : o,
    )
    setAutoFollowSaving(true)
    try {
      await subsiteAdminDomain.updateBrand({ auto_follow_main_price_increase: enabled })
      toast.notify({
        tone: 'success',
        title: skipUndo
          ? isZh
            ? '已撤销主站涨价跟随变更'
            : 'Reverted auto-follow setting'
          : t('subsite.workspace.groups.autoFollowSaved'),
        ...(skipUndo || prev === enabled
          ? {}
          : {
              undoLabel: isZh ? '撤销' : 'Undo',
              onUndo: () => {
                void toggleAutoFollow(prev, true)
              },
            }),
      })
    } catch (err) {
      setOverviewDirect((o) =>
        o ? { ...o, subsite: { ...o.subsite, auto_follow_main_price_increase: prev } } : o,
      )
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to update auto-follow setting'),
      })
    } finally {
      setAutoFollowSaving(false)
    }
  }

  const toggleRateHints = async (enabled: boolean, skipUndo = false) => {
    if (isReadOnly || rateHintsSaving || !overview) return
    const prev = overview.subsite.show_rate_change_hints ?? true
    setOverviewDirect((o) =>
      o ? { ...o, subsite: { ...o.subsite, show_rate_change_hints: enabled } } : o,
    )
    setRateHintsSaving(true)
    try {
      await subsiteAdminDomain.updateBrand({ show_rate_change_hints: enabled })
      toast.notify({
        tone: 'success',
        title: skipUndo
          ? isZh
            ? '已撤销费率变动提示变更'
            : 'Reverted rate-change hint setting'
          : t('subsite.workspace.groups.rateHintsSaved'),
        ...(skipUndo || prev === enabled
          ? {}
          : {
              undoLabel: isZh ? '撤销' : 'Undo',
              onUndo: () => {
                void toggleRateHints(prev, true)
              },
            }),
      })
    } catch (err) {
      setOverviewDirect((o) =>
        o ? { ...o, subsite: { ...o.subsite, show_rate_change_hints: prev } } : o,
      )
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to update rate-change hints'),
      })
    } finally {
      setRateHintsSaving(false)
    }
  }

  const saveAutoSyncRule = async () => {
    if (isReadOnly || autoSyncSaving || !overview) return
    const rawVal = Number(autoSyncForm.markup_value)
    if (!Number.isFinite(rawVal) || rawVal < 0) {
      toast.notify({ tone: 'danger', title: t('subsite.workspace.groups.autoSyncValueInvalid') })
      return
    }
    setAutoSyncSaving(true)
    try {
      const res = await subsiteAdminDomain.updateGroupAutoSyncRule({
        enabled: autoSyncForm.enabled,
        pricing_mode: autoSyncForm.pricing_mode,
        markup_value: rawVal,
        apply_existing: autoSyncForm.enabled && autoSyncForm.apply_existing,
      })
      setOverviewDirect((o) =>
        o ? { ...o, subsite: { ...o.subsite, group_auto_sync_rule: res.rule } } : o,
      )
      setAutoSyncForm({
        enabled: res.rule.enabled,
        pricing_mode: normalizePricingMode(res.rule.pricing_mode),
        markup_value: Number(res.rule.markup_value ?? 0),
        apply_existing: false,
      })
      if (autoSyncForm.apply_existing || res.added_count > 0) {
        toast.notify({
          tone: 'success',
          title: t('subsite.workspace.groups.autoSyncSavedWithCounts', {
            added: res.added_count,
            skipped: res.skipped_count,
          }),
        })
        await loadDistributionGroups()
      } else {
        toast.notify({ tone: 'success', title: t('subsite.workspace.groups.autoSyncSaved') })
      }
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to save auto-sync rule'),
      })
    } finally {
      setAutoSyncSaving(false)
    }
  }

  // Self-operated group actions
  const openSelfGroupDialog = (g?: SubsiteSelfOperatedGroupItem) => {
    if (g) {
      const mode: SelfOperatedFundingMode =
        g.self_operated_funding_mode === 'bonus_only' ? 'bonus_only' : 'balance_only'
      setEditingGroupId(g.id)
      setOrigFundingMode(mode)
      setGroupForm({
        name: g.name,
        description: g.description || '',
        platform: g.platform,
        rate_multiplier: g.rate_multiplier,
        search_price_per_1k:
          g.search_price_per_1k !== null && g.search_price_per_1k !== undefined
            ? String(g.search_price_per_1k)
            : '',
        self_operated_funding_mode: mode,
        status: g.status || 'active',
      })
    } else {
      setEditingGroupId(null)
      setOrigFundingMode('balance_only')
      setGroupForm({
        name: '',
        description: '',
        platform: 'anthropic',
        rate_multiplier: 1,
        search_price_per_1k: '',
        self_operated_funding_mode: 'balance_only',
        status: 'active',
      })
    }
    setGroupDialogOpen(true)
  }

  const submitSelfGroup = async () => {
    if (searchPriceError) {
      toast.notify({ tone: 'danger', title: searchPriceError })
      return
    }
    const trimmed = groupForm.search_price_per_1k.trim()
    const searchPricePayload = trimmed === '' ? null : Number(trimmed)
    setSaving(true)
    try {
      if (editingGroupId) {
        await subsiteAdminDomain.updateSelfOperatedGroup(editingGroupId, {
          name: groupForm.name.trim(),
          description: groupForm.description.trim(),
          status: groupForm.status,
          rate_multiplier: groupForm.rate_multiplier,
          search_price_per_1k: searchPricePayload,
          self_operated_funding_mode: groupForm.self_operated_funding_mode,
        })
      } else {
        await subsiteAdminDomain.createSelfOperatedGroup({
          name: groupForm.name.trim(),
          description: groupForm.description.trim(),
          platform: groupForm.platform,
          rate_multiplier: groupForm.rate_multiplier,
          search_price_per_1k: searchPricePayload,
          self_operated_funding_mode: groupForm.self_operated_funding_mode,
        })
      }
      setGroupDialogOpen(false)
      toast.notify({ tone: 'success', title: t('subsite.workspace.selfOperated.groupSaved') })
      await Promise.all([loadSelfGroups(), loadOverview(true)])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to save self-operated group'),
      })
    } finally {
      setSaving(false)
    }
  }

  const handleSaveSelfGroupClick = () => {
    if (editingGroupId && origFundingMode !== groupForm.self_operated_funding_mode) {
      setFundingFlipOpen(true)
      return
    }
    void submitSelfGroup()
  }

  const confirmDeleteGroup = async () => {
    const g = pendingDeleteGroup
    if (!g) return
    setPendingDeleteGroup(null)
    const prev = selfGroups
    setSelfGroups((list) => list.filter((item) => item.id !== g.id))
    try {
      await subsiteAdminDomain.deleteSelfOperatedGroup(g.id)
      toast.notify({ tone: 'success', title: t('subsite.workspace.selfOperated.groupDeleted') })
      await loadOverview(true)
    } catch (err) {
      setSelfGroups(prev)
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to delete self-operated group'),
      })
    }
  }

  const openBindDialog = async (g: SubsiteSelfOperatedGroupItem) => {
    setBindingGroup(g)
    setSelectedAccountIds([...(g.account_ids || [])])
    if (!selfAccounts.length) {
      await loadSelfAccounts()
    }
    setBindDialogOpen(true)
  }

  const submitBindAccounts = async () => {
    if (!bindingGroup) return
    setSaving(true)
    try {
      await subsiteAdminDomain.bindSelfOperatedGroupAccounts(bindingGroup.id, selectedAccountIds)
      setBindDialogOpen(false)
      toast.notify({ tone: 'success', title: t('subsite.workspace.selfOperated.groupSaved') })
      await loadSelfGroups()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to bind accounts'),
      })
    } finally {
      setSaving(false)
    }
  }

  // Self-operated account actions
  const openAccountDialog = (acc?: SubsiteSelfOperatedAccountItem) => {
    if (acc) {
      setEditingAccountId(acc.id)
      setOriginalBaseUrl(acc.base_url || '')
      setAccountForm({
        name: acc.name,
        platform: acc.platform,
        type: acc.type,
        status: acc.status || 'active',
        schedulable: acc.schedulable,
        priority: acc.priority,
        concurrency: acc.concurrency,
        rate_multiplier: acc.rate_multiplier,
        notes: acc.notes || '',
        base_url: acc.base_url || '',
        api_key: '',
        access_token: '',
        refresh_token: '',
        session_key: '',
        region: acc.region || 'us-east-1',
        auth_mode: acc.auth_mode || 'aksk',
        access_key_id: '',
        secret_access_key: '',
      })
    } else {
      setEditingAccountId(null)
      setOriginalBaseUrl('')
      setAccountForm({
        name: '',
        platform: 'anthropic',
        type: 'apikey',
        status: 'active',
        schedulable: true,
        priority: 10,
        concurrency: 5,
        rate_multiplier: 1,
        notes: '',
        base_url: '',
        api_key: '',
        access_token: '',
        refresh_token: '',
        session_key: '',
        region: 'us-east-1',
        auth_mode: 'aksk',
        access_key_id: '',
        secret_access_key: '',
      })
    }
    setAccountDialogOpen(true)
  }

  const buildCredentials = (): Record<string, unknown> => {
    const creds: Record<string, unknown> = {}
    const tp = accountForm.type
    if (tp === 'apikey' || tp === 'upstream') {
      if (accountForm.base_url.trim()) creds.base_url = accountForm.base_url.trim()
      if (accountForm.api_key.trim()) creds.api_key = accountForm.api_key.trim()
    } else if (tp === 'oauth' || tp === 'setup-token') {
      if (accountForm.access_token.trim()) creds.access_token = accountForm.access_token.trim()
      if (accountForm.refresh_token.trim()) creds.refresh_token = accountForm.refresh_token.trim()
      if (accountForm.session_key.trim()) creds.session_key = accountForm.session_key.trim()
    } else if (tp === 'bedrock') {
      if (accountForm.region.trim()) creds.region = accountForm.region.trim()
      creds.auth_mode = accountForm.auth_mode
      if (accountForm.auth_mode === 'apikey') {
        if (accountForm.api_key.trim()) creds.api_key = accountForm.api_key.trim()
      } else {
        if (accountForm.access_key_id.trim()) creds.access_key_id = accountForm.access_key_id.trim()
        if (accountForm.secret_access_key.trim()) {
          creds.secret_access_key = accountForm.secret_access_key.trim()
        }
      }
    }
    return creds
  }

  const submitSelfAccount = async () => {
    const creds = buildCredentials()
    if (
      editingAccountId &&
      (accountForm.type === 'apikey' || accountForm.type === 'upstream') &&
      accountForm.base_url.trim() !== originalBaseUrl.trim() &&
      !accountForm.api_key.trim()
    ) {
      toast.notify({
        tone: 'warning',
        title: t('subsite.workspace.selfOperated.baseUrlChangeNeedKey'),
      })
      return
    }
    setSaving(true)
    try {
      if (editingAccountId) {
        await subsiteAdminDomain.updateSelfOperatedAccount(editingAccountId, {
          name: accountForm.name.trim(),
          status: accountForm.status,
          schedulable: accountForm.schedulable,
          priority: accountForm.priority,
          concurrency: accountForm.concurrency,
          rate_multiplier: accountForm.rate_multiplier,
          notes: accountForm.notes.trim(),
          ...(Object.keys(creds).length > 0 ? { credentials: creds } : {}),
        })
      } else {
        await subsiteAdminDomain.createSelfOperatedAccount({
          name: accountForm.name.trim(),
          platform: accountForm.platform,
          type: accountForm.type,
          priority: accountForm.priority,
          concurrency: accountForm.concurrency,
          rate_multiplier: accountForm.rate_multiplier,
          notes: accountForm.notes.trim(),
          credentials: creds,
        })
      }
      setAccountDialogOpen(false)
      toast.notify({ tone: 'success', title: t('subsite.workspace.selfOperated.accountSaved') })
      await Promise.all([loadSelfAccounts(), loadOverview(true)])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to save self-operated account'),
      })
    } finally {
      setSaving(false)
    }
  }

  const confirmDeleteAccount = async () => {
    const acc = pendingDeleteAccount
    if (!acc) return
    setPendingDeleteAccount(null)
    const prev = selfAccounts
    setSelfAccounts((list) => list.filter((item) => item.id !== acc.id))
    try {
      await subsiteAdminDomain.deleteSelfOperatedAccount(acc.id)
      toast.notify({ tone: 'success', title: t('subsite.workspace.selfOperated.accountDeleted') })
      await loadOverview(true)
    } catch (err) {
      setSelfAccounts(prev)
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to delete self-operated account'),
      })
    }
  }

  if (!overview) return null

  return (
    <div className="subsite-stack">
      <div className="subsite-between">
        <UiSegmentedControl
          value={subTab}
          label={t('nav.subsiteChannels')}
          options={[
            { value: 'distribution', label: t('subsite.workspace.channels.distributionTab') },
            {
              value: 'selfGroups',
              label: `${t('subsite.workspace.channels.selfGroupsTab')}${
                selfOperatedOverview
                  ? ` (${selfOperatedOverview.used_groups}/${selfOperatedOverview.max_groups})`
                  : ''
              }`,
            },
            {
              value: 'selfAccounts',
              label: `${t('subsite.workspace.channels.selfAccountsTab')}${
                selfOperatedOverview
                  ? ` (${selfOperatedOverview.used_accounts}/${selfOperatedOverview.max_accounts})`
                  : ''
              }`,
            },
          ]}
          onValueChange={(v) => requestSwitchTab(v as ChannelsSubTab)}
        />
      </div>

      {/* ==================== Tab 1: Distribution Groups (L1) ==================== */}
      {subTab === 'distribution' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          {/* Policy toggles & Auto-sync rule */}
          <div className="subsite-toggle-list">
            <div className="subsite-toggle-row">
              <div>
                <strong>{t('subsite.workspace.groups.autoFollowLabel')}</strong>
                <div className="subsite-muted-note">{t('subsite.workspace.groups.autoFollowHint')}</div>
              </div>
              <UiSwitch
                label={t('subsite.workspace.groups.autoFollowLabel')}
                hideLabel
                checked={Boolean(overview.subsite.auto_follow_main_price_increase)}
                disabled={isReadOnly || autoFollowSaving}
                onCheckedChange={(v) => void toggleAutoFollow(v)}
              />
            </div>
            <div className="subsite-toggle-row">
              <div>
                <strong>{t('subsite.workspace.groups.rateHintsLabel')}</strong>
                <div className="subsite-muted-note">{t('subsite.workspace.groups.rateHintsHint')}</div>
              </div>
              <UiSwitch
                label={t('subsite.workspace.groups.rateHintsLabel')}
                hideLabel
                checked={overview.subsite.show_rate_change_hints ?? true}
                disabled={isReadOnly || rateHintsSaving}
                onCheckedChange={(v) => void toggleRateHints(v)}
              />
            </div>
          </div>

          <div className="subsite-soft-panel subsite-stack-sm">
            <div className="subsite-between">
              <div>
                <strong>{t('subsite.workspace.groups.autoSyncLabel')}</strong>
                <div className="subsite-muted-note">{t('subsite.workspace.groups.autoSyncHint')}</div>
              </div>
              <UiSwitch
                label={t('subsite.workspace.groups.autoSyncLabel')}
                hideLabel
                checked={autoSyncForm.enabled}
                disabled={isReadOnly || autoSyncSaving}
                onCheckedChange={(v) => setAutoSyncForm((f) => ({ ...f, enabled: v }))}
              />
            </div>
            {autoSyncForm.enabled ? (
              <div className="subsite-inline-form">
                <UiSelect
                  label={t('subsite.workspace.groups.pricingModeLabel')}
                  hideLabel
                  value={autoSyncForm.pricing_mode}
                  disabled={isReadOnly}
                  options={[
                    { value: 'markup_percent', label: t('subsite.workspace.groups.modeMarkupPercent') },
                    { value: 'markup_delta', label: t('subsite.workspace.groups.modeMarkupDelta') },
                    { value: 'fixed', label: t('subsite.workspace.groups.modeFixed') },
                  ]}
                  onValueChange={(val) =>
                    setAutoSyncForm((f) => ({
                      ...f,
                      pricing_mode: normalizePricingMode(val),
                      markup_value: Math.max(0, Number(f.markup_value) || 0),
                    }))
                  }
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={autoSyncForm.markup_value}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    setAutoSyncForm((f) => ({ ...f, markup_value: Number(e.target.value) }))
                  }
                />
                <label className="subsite-inline-actions" style={{ fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={autoSyncForm.apply_existing}
                    disabled={isReadOnly}
                    onChange={(e) =>
                      setAutoSyncForm((f) => ({ ...f, apply_existing: e.target.checked }))
                    }
                  />
                  <span>{t('subsite.workspace.groups.autoSyncApplyExisting')}</span>
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isReadOnly || autoSyncSaving}
                  onClick={() => void saveAutoSyncRule()}
                >
                  {t('subsite.workspace.groups.autoSyncSaveBtn')}
                </button>
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isReadOnly || autoSyncSaving}
                  onClick={() => void saveAutoSyncRule()}
                >
                  {t('subsite.workspace.groups.autoSyncSaveBtn')}
                </button>
              </div>
            )}
          </div>

          {/* Platform filter pills + Search + Bulk pricing */}
          <div className="subsite-between">
            <div className="subsite-inline-actions">
              <button
                type="button"
                className={`b3-pill${platformFilter === 'all' ? ' is-active' : ''}`}
                aria-pressed={platformFilter === 'all'}
                onClick={() => setPlatformFilter('all')}
              >
                {t('subsite.workspace.groups.allPlatforms')} ({ownerGroups.length})
              </button>
              {platformStats.map((st) => (
                <button
                  key={st.platform}
                  type="button"
                  className={`b3-pill${platformFilter === st.platform ? ' is-active' : ''}`}
                  aria-pressed={platformFilter === st.platform}
                  onClick={() => setPlatformFilter(st.platform)}
                >
                  {st.label} ({st.enabled}/{st.total})
                </button>
              ))}
            </div>
            <input
              type="search"
              className="input"
              style={{ maxWidth: 260 }}
              value={groupSearch}
              placeholder={t('subsite.workspace.groups.searchPlaceholder')}
              onChange={(e) => setGroupSearch(e.target.value)}
            />
          </div>

          {/* Bulk toolbar */}
          <div className="subsite-soft-panel subsite-between">
            <div className="subsite-inline-form">
              <span className="subsite-muted-note">{t('subsite.workspace.groups.batchPricingLabel')}</span>
              <UiSelect
                label={t('subsite.workspace.groups.batchPricingLabel')}
                hideLabel
                style={{ width: 'auto' }}
                value={bulkPricingMode}
                disabled={isReadOnly}
                options={[
                  { value: 'markup_percent', label: t('subsite.workspace.groups.modeMarkupPercent') },
                  { value: 'markup_delta', label: t('subsite.workspace.groups.modeMarkupDelta') },
                  { value: 'fixed', label: t('subsite.workspace.groups.modeFixed') },
                ]}
                onValueChange={(val) => {
                  const m = normalizePricingMode(val)
                  setBulkPricingMode(m)
                  if (m === 'markup_percent') setBulkMarkupValue(15)
                  else if (m === 'markup_delta') setBulkMarkupValue(0.15)
                }}
              />
              {bulkPricingMode !== 'fixed' ? (
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  style={{ width: 96, flex: 'none' }}
                  value={bulkMarkupValue}
                  disabled={isReadOnly}
                  onChange={(e) => setBulkMarkupValue(Number(e.target.value))}
                />
              ) : null}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isReadOnly || !filteredGroups.length}
                onClick={applyBulkPricing}
              >
                {t('subsite.workspace.groups.applyPricingToFiltered')}
              </button>
            </div>
            <div className="subsite-inline-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isReadOnly || saving || !filteredGroups.length}
                onClick={() => void batchUpsertTargets(filteredGroups, true)}
              >
                {t('subsite.workspace.groups.enableFiltered')}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isReadOnly || saving || !filteredGroups.length}
                onClick={() => void batchUpsertTargets(filteredGroups, false)}
              >
                {t('subsite.workspace.groups.disableFiltered')}
              </button>
              {dirtyGroups.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isReadOnly || saving}
                  onClick={() => void batchUpsertTargets(dirtyGroups)}
                >
                  {t('subsite.workspace.groups.saveAllDirty', { count: dirtyGroups.length })}
                </button>
              ) : null}
            </div>
          </div>

          {tabLoading ? (
            <p className="subsite-muted-note">{t('subsite.common.loading')}</p>
          ) : filteredGroups.length === 0 ? (
            <p className="subsite-muted-note">{t('subsite.common.empty')}</p>
          ) : (
            <div className="b3-table-wrap">
              <table className="b3-table">
                <thead>
                  <tr>
                    <th>{t('subsite.workspace.groups.displayName')}</th>
                    <th>{t('subsite.workspace.groups.floorLabel')}</th>
                    <th>{t('subsite.workspace.groups.pricingModeLabel')}</th>
                    <th>{t('subsite.workspace.groups.rateMultiplier')}</th>
                    <th>{t('subsite.workspace.groups.enabledLabel')}</th>
                    <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGroups.map((grp) => {
                    const eff = previewEffectiveRate(grp)
                    const invalid = isGroupRateInvalid(grp)
                    const mode = normalizePricingMode(grp.pricing_mode)
                    return (
                      <tr key={grp.group_id}>
                        <td data-cell="primary" data-label={t('subsite.workspace.groups.displayName')}>
                          <div className="subsite-stack-sm" style={{ gap: 6 }}>
                            <div className="subsite-inline-actions">
                              <UiBadge tone="neutral">{ownerPlatformLabel(grp.platform)}</UiBadge>
                              <strong>{grp.group_name}</strong>
                            </div>
                            <input
                              type="text"
                              className="input"
                              value={grp.display_name}
                              disabled={isReadOnly}
                              placeholder={grp.group_name}
                              onChange={(e) =>
                                updateGroupField(grp.group_id, (item) => ({
                                  ...item,
                                  display_name: e.target.value,
                                }))
                              }
                            />
                            {grp.floor_breached ? (
                              <UiBadge tone="warning">
                                {t('subsite.workspace.groups.floorBreachedBadge', {
                                  configured: grp.configured_rate ?? grp.rate_multiplier,
                                  floor: grp.platform_base_rate,
                                })}
                              </UiBadge>
                            ) : null}
                            {grp.image_rate_independent && grp.image_rate_multiplier ? (
                              <small className="subsite-muted-note">
                                {t('subsite.workspace.groups.independentImageRateBadge', {
                                  rate: grp.image_rate_multiplier,
                                })}
                              </small>
                            ) : null}
                            {grp.video_rate_independent && grp.video_rate_multiplier ? (
                              <small className="subsite-muted-note">
                                {t('subsite.workspace.groups.independentVideoRateBadge', {
                                  rate: grp.video_rate_multiplier,
                                })}
                              </small>
                            ) : null}
                            {grp.peak_rate_enabled && grp.peak_start && grp.peak_end ? (
                              <small className="subsite-muted-note">
                                {t('subsite.workspace.groups.peakRateFollowBadge', {
                                  start: grp.peak_start,
                                  end: grp.peak_end,
                                  rate: grp.peak_rate_multiplier ?? grp.platform_base_rate,
                                })}
                              </small>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t('subsite.workspace.groups.floorLabel')} className="b3-mono">
                          <div>{grp.platform_base_rate}x</div>
                          <small className="subsite-muted-note">
                            {t('subsite.workspace.groups.capLabel')} {grp.max_allowed_rate}x
                          </small>
                        </td>
                        <td data-label={t('subsite.workspace.groups.pricingModeLabel')}>
                          <UiSelect
                            label={t('subsite.workspace.groups.pricingModeLabel')}
                            hideLabel
                            value={mode}
                            disabled={isReadOnly}
                            options={[
                              { value: 'fixed', label: t('subsite.workspace.groups.modeFixed') },
                              {
                                value: 'markup_percent',
                                label: t('subsite.workspace.groups.modeMarkupPercent'),
                              },
                              {
                                value: 'markup_delta',
                                label: t('subsite.workspace.groups.modeMarkupDelta'),
                              },
                            ]}
                            onValueChange={(val) => handleGroupModeChange(grp, val)}
                          />
                        </td>
                        <td data-label={t('subsite.workspace.groups.rateMultiplier')}>
                          <div className="subsite-stack-sm" style={{ gap: 4 }}>
                            {mode === 'fixed' ? (
                              <input
                                type="number"
                                step="0.01"
                                min={grp.platform_base_rate}
                                max={grp.max_allowed_rate > 0 ? grp.max_allowed_rate : undefined}
                                className="input"
                                style={{ maxWidth: 110 }}
                                value={grp.rate_multiplier}
                                disabled={isReadOnly}
                                onChange={(e) =>
                                  updateGroupField(grp.group_id, (item) => ({
                                    ...item,
                                    rate_multiplier: Number(e.target.value),
                                  }))
                                }
                              />
                            ) : (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="input"
                                style={{ maxWidth: 110 }}
                                value={grp.markup_value ?? 0}
                                disabled={isReadOnly}
                                onChange={(e) =>
                                  handleGroupMarkupChange(grp, Number(e.target.value))
                                }
                              />
                            )}
                            <small className="subsite-muted-note b3-mono">
                              {t('subsite.workspace.groups.effectivePreview', {
                                rate: Number.isFinite(eff) ? eff : '—',
                              })}
                            </small>
                            {invalid ? (
                              <small style={{ color: 'var(--danger, #dc2626)' }}>
                                {t('subsite.workspace.groups.rateOutOfRangeInline', {
                                  min: grp.platform_base_rate,
                                  max: grp.max_allowed_rate,
                                })}
                              </small>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t('subsite.workspace.groups.enabledLabel')}>
                          <UiSwitch
                            label={grp.display_name || grp.group_name}
                            hideLabel
                            checked={grp.enabled}
                            disabled={isReadOnly}
                            onCheckedChange={(v) =>
                              updateGroupField(grp.group_id, (item) => ({ ...item, enabled: v }))
                            }
                          />
                        </td>
                        <td data-cell="actions" data-label={t('subsite.common.actions')}>
                          <div className="b3-key-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isReadOnly}
                              onClick={() =>
                                updateGroupField(grp.group_id, (item) => ({
                                  ...item,
                                  markup_value: 0,
                                  rate_multiplier: item.platform_base_rate,
                                }))
                              }
                            >
                              {t('subsite.workspace.groups.resetToFloor')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isReadOnly || saving || invalid}
                              onClick={() => void saveSingleGroup(grp)}
                            >
                              {t('subsite.common.save')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* ==================== Tab 2: Self-Operated Groups ==================== */}
      {subTab === 'selfGroups' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-section-head">
            <div>
              <h2>{t('subsite.workspace.channels.selfGroupsTab')}</h2>
              <p>{t('subsite.workspace.selfOperated.fundingModeHint')}</p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isReadOnly || selfOperatedDisabled || groupQuotaFull}
              onClick={() => openSelfGroupDialog()}
            >
              <Plus size={14} />
              <span>{t('subsite.workspace.selfOperated.createGroupBtn')}</span>
            </button>
          </div>
          {selfOperatedDisabled ? (
            <div className="subsite-banner is-warning">
              {t('subsite.workspace.selfOperated.disabledNotice')}
            </div>
          ) : null}

          <div className="b3-table-wrap">
            <table className="b3-table">
              <thead>
                <tr>
                  <th>{t('subsite.workspace.selfOperated.nameCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.platformCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.fundingModeCol')}</th>
                  <th>{t('subsite.workspace.groups.rateMultiplier')}</th>
                  <th>{t('subsite.workspace.selfOperated.boundAccountsCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.statusCol')}</th>
                  <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {selfGroups.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                      {tabLoading ? t('subsite.common.loading') : t('subsite.common.empty')}
                    </td>
                  </tr>
                ) : (
                  selfGroups.map((g) => (
                    <tr key={g.id}>
                      <td data-cell="primary" data-label={t('subsite.workspace.selfOperated.nameCol')}>
                        <strong>{g.name}</strong>
                        {g.description ? (
                          <div className="subsite-muted-note">{g.description}</div>
                        ) : null}
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.platformCol')}>
                        <UiBadge tone="neutral">{ownerPlatformLabel(g.platform)}</UiBadge>
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.fundingModeCol')}>
                        <UiBadge tone={g.self_operated_funding_mode === 'bonus_only' ? 'warning' : 'accent'}>
                          {fundingModeLabel(g.self_operated_funding_mode)}
                        </UiBadge>
                      </td>
                      <td data-label={t('subsite.workspace.groups.rateMultiplier')} className="b3-mono">
                        <div>{g.rate_multiplier}x</div>
                        {g.search_price_per_1k !== null && g.search_price_per_1k !== undefined ? (
                          <small className="subsite-muted-note">
                            {g.search_price_per_1k === 0
                              ? t('subsite.workspace.selfOperated.searchPriceBadgeFree')
                              : t('subsite.workspace.selfOperated.searchPriceBadgeValue', {
                                  price: g.search_price_per_1k,
                                })}
                          </small>
                        ) : null}
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.boundAccountsCol')} className="b3-mono">
                        {g.active_account_count} / {g.account_count}
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.statusCol')}>
                        <UiBadge tone={g.status === 'active' ? 'success' : 'neutral'}>
                          {g.status === 'active'
                            ? t('subsite.common.active')
                            : t('subsite.common.disabled')}
                        </UiBadge>
                      </td>
                      <td data-cell="actions" data-label={t('subsite.common.actions')}>
                        <div className="b3-key-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly || selfOperatedDisabled}
                            onClick={() => void openBindDialog(g)}
                          >
                            {t('subsite.workspace.selfOperated.bindAccountsBtn')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly || selfOperatedDisabled}
                            onClick={() => openSelfGroupDialog(g)}
                          >
                            {t('subsite.common.edit')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly || selfOperatedDisabled}
                            onClick={() => setPendingDeleteGroup(g)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* ==================== Tab 3: Self-Operated Accounts ==================== */}
      {subTab === 'selfAccounts' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-section-head">
            <div>
              <h2>{t('subsite.workspace.channels.selfAccountsTab')}</h2>
              <p>{t('subsite.workspace.selfOperated.overviewDesc')}</p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isReadOnly || selfOperatedDisabled || accountQuotaFull}
              onClick={() => openAccountDialog()}
            >
              <Plus size={14} />
              <span>{t('subsite.workspace.selfOperated.createAccountBtn')}</span>
            </button>
          </div>
          {selfOperatedDisabled ? (
            <div className="subsite-banner is-warning">
              {t('subsite.workspace.selfOperated.disabledNotice')}
            </div>
          ) : null}

          <div className="subsite-inline-form">
            <input
              type="search"
              className="input"
              value={accSearch}
              placeholder={t('subsite.workspace.selfOperated.searchAccountPlaceholder')}
              onChange={(e) => setAccSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadSelfAccounts()
              }}
            />
            <UiSelect
              label={t('subsite.workspace.selfOperated.platformCol')}
              hideLabel
              style={{ width: 'auto' }}
              value={accPlatform}
              options={[
                { value: '', label: t('subsite.workspace.groups.allPlatforms') },
                ...SELF_OPERATED_PLATFORMS.map((p) => ({
                  value: p,
                  label: ownerPlatformLabel(p),
                })),
              ]}
              onValueChange={(val) => {
                setAccPlatform(val)
                void loadSelfAccounts(undefined, val)
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadSelfAccounts()}
            >
              {t('subsite.common.refresh')}
            </button>
          </div>

          <div className="b3-table-wrap">
            <table className="b3-table">
              <thead>
                <tr>
                  <th>{t('subsite.workspace.selfOperated.nameCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.platformTypeCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.credentialCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.priorityConcCol')}</th>
                  <th>{t('subsite.workspace.selfOperated.statusCol')}</th>
                  <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {selfAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                      {tabLoading ? t('subsite.common.loading') : t('subsite.common.empty')}
                    </td>
                  </tr>
                ) : (
                  selfAccounts.map((acc) => (
                    <tr key={acc.id}>
                      <td data-cell="primary" data-label={t('subsite.workspace.selfOperated.nameCol')}>
                        <strong>{acc.name}</strong>
                        {acc.base_url ? (
                          <div className="subsite-muted-note b3-mono">{acc.base_url}</div>
                        ) : null}
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.platformTypeCol')}>
                        <div className="subsite-inline-actions">
                          <UiBadge tone="neutral">{ownerPlatformLabel(acc.platform)}</UiBadge>
                          <UiBadge tone="accent">{accountTypeLabel(acc.type)}</UiBadge>
                        </div>
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.credentialCol')} className="b3-mono">
                        {acc.masked_credential || '—'}
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.priorityConcCol')} className="b3-mono">
                        P{acc.priority} / {acc.concurrency} · {acc.rate_multiplier}x
                      </td>
                      <td data-label={t('subsite.workspace.selfOperated.statusCol')}>
                        <div className="subsite-inline-actions">
                          <UiBadge tone={acc.status === 'active' ? 'success' : 'neutral'}>
                            {acc.status === 'active'
                              ? t('subsite.common.active')
                              : t('subsite.common.disabled')}
                          </UiBadge>
                          {!acc.schedulable ? (
                            <UiBadge tone="warning">
                              {t('subsite.workspace.selfOperated.unschedulable')}
                            </UiBadge>
                          ) : null}
                        </div>
                      </td>
                      <td data-cell="actions" data-label={t('subsite.common.actions')}>
                        <div className="b3-key-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly || selfOperatedDisabled}
                            onClick={() => openAccountDialog(acc)}
                          >
                            {t('subsite.common.edit')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly || selfOperatedDisabled}
                            onClick={() => setPendingDeleteAccount(acc)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* ==================== Dialog: Create / Edit Self-Operated Group ==================== */}
      <UiDialog
        open={groupDialogOpen}
        className="pearl-dialog-top"
        onOpenChange={setGroupDialogOpen}
        title={
          editingGroupId
            ? t('subsite.workspace.selfOperated.editGroupTitle')
            : t('subsite.workspace.selfOperated.createGroupBtn')
        }
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setGroupDialogOpen(false)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || !groupForm.name.trim() || Boolean(searchPriceError)}
              onClick={handleSaveSelfGroupClick}
            >
              {t('subsite.common.save')}
            </button>
          </div>
        }
      >
        <div className="subsite-form-grid">
          <label className="subsite-field">
            <span>{t('subsite.workspace.selfOperated.nameCol')}</span>
            <input
              type="text"
              className="input"
              value={groupForm.name}
              onChange={(e) => setGroupForm((f) => ({ ...f, name: e.target.value }))}
            />
          </label>
          <div className="subsite-field">
            <span>{t('subsite.workspace.selfOperated.platformCol')}</span>
            <UiSelect
              label={t('subsite.workspace.selfOperated.platformCol')}
              hideLabel
              value={groupForm.platform}
              disabled={Boolean(editingGroupId)}
              options={SELF_OPERATED_PLATFORMS.map((p) => ({
                value: p,
                label: ownerPlatformLabel(p),
              }))}
              onValueChange={(val) => setGroupForm((f) => ({ ...f, platform: val }))}
            />
          </div>
          <label className="subsite-field">
            <span>{t('subsite.workspace.groups.rateMultiplier')}</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className="input"
              value={groupForm.rate_multiplier}
              onChange={(e) =>
                setGroupForm((f) => ({ ...f, rate_multiplier: Number(e.target.value) }))
              }
            />
          </label>
          <div className="subsite-field">
            <span>{t('subsite.workspace.selfOperated.fundingModeCol')}</span>
            <UiSelect
              label={t('subsite.workspace.selfOperated.fundingModeCol')}
              hideLabel
              value={groupForm.self_operated_funding_mode}
              options={[
                {
                  value: 'balance_only',
                  label: t('subsite.workspace.selfOperated.modeBalanceOnly'),
                },
                { value: 'bonus_only', label: t('subsite.workspace.selfOperated.modeBonusOnly') },
              ]}
              onValueChange={(val) =>
                setGroupForm((f) => ({
                  ...f,
                  self_operated_funding_mode: val as SelfOperatedFundingMode,
                }))
              }
            />
          </div>
          <label className="subsite-field">
            <span>{t('subsite.workspace.selfOperated.searchPriceLabel')}</span>
            <input
              type="text"
              className="input"
              value={groupForm.search_price_per_1k}
              placeholder={t('subsite.workspace.selfOperated.searchPricePlaceholder')}
              onChange={(e) =>
                setGroupForm((f) => ({ ...f, search_price_per_1k: e.target.value }))
              }
            />
            {searchPriceError ? (
              <small style={{ color: 'var(--danger, #dc2626)' }}>{searchPriceError}</small>
            ) : null}
          </label>
          {editingGroupId ? (
            <div className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.statusCol')}</span>
              <UiSelect
                label={t('subsite.workspace.selfOperated.statusCol')}
                hideLabel
                value={groupForm.status}
                options={[
                  { value: 'active', label: t('subsite.common.active') },
                  { value: 'disabled', label: t('subsite.common.disabled') },
                ]}
                onValueChange={(val) => setGroupForm((f) => ({ ...f, status: val }))}
              />
            </div>
          ) : null}
          <label className="subsite-field subsite-span-full">
            <span>{t('subsite.workspace.groups.description')}</span>
            <textarea
              rows={2}
              className="input"
              value={groupForm.description}
              onChange={(e) => setGroupForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
        </div>
      </UiDialog>

      {/* ==================== Dialog: Bind Accounts ==================== */}
      <UiDialog
        open={bindDialogOpen}
        className="pearl-dialog-top"
        onOpenChange={setBindDialogOpen}
        title={`${t('subsite.workspace.selfOperated.bindAccountsBtn')} · ${bindingGroup?.name || ''}`}
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setBindDialogOpen(false)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void submitBindAccounts()}
            >
              {t('subsite.common.save')}
            </button>
          </div>
        }
      >
        <p className="subsite-muted-note">{t('subsite.workspace.selfOperated.bindAccountsHint')}</p>
        <div className="subsite-toggle-list" style={{ marginTop: 10 }}>
          {samePlatformAccounts.length === 0 ? (
            <p className="subsite-muted-note">{t('subsite.common.empty')}</p>
          ) : (
            samePlatformAccounts.map((acc) => {
              const checked = selectedAccountIds.includes(acc.id)
              return (
                <label key={acc.id} className="subsite-toggle-row" style={{ cursor: 'pointer' }}>
                  <div>
                    <strong>{acc.name}</strong>
                    <div className="subsite-muted-note b3-mono">
                      {accountTypeLabel(acc.type)} · {acc.masked_credential || '—'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedAccountIds((ids) => [...ids, acc.id])
                      } else {
                        setSelectedAccountIds((ids) => ids.filter((id) => id !== acc.id))
                      }
                    }}
                  />
                </label>
              )
            })
          )}
        </div>
      </UiDialog>

      {/* ==================== Dialog: Create / Edit Self-Operated Account ==================== */}
      <UiDialog
        open={accountDialogOpen}
        className="pearl-dialog-top"
        onOpenChange={setAccountDialogOpen}
        title={
          editingAccountId
            ? t('subsite.workspace.selfOperated.editAccountTitle')
            : t('subsite.workspace.selfOperated.createAccountBtn')
        }
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setAccountDialogOpen(false)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || !accountForm.name.trim()}
              onClick={() => void submitSelfAccount()}
            >
              {t('subsite.common.save')}
            </button>
          </div>
        }
      >
        <div className="subsite-stack-sm">
          <div className="subsite-form-grid">
            <label className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.nameCol')}</span>
              <input
                type="text"
                className="input"
                value={accountForm.name}
                onChange={(e) => setAccountForm((f) => ({ ...f, name: e.target.value }))}
              />
            </label>
            <div className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.platformCol')}</span>
              <UiSelect
                label={t('subsite.workspace.selfOperated.platformCol')}
                hideLabel
                value={accountForm.platform}
                disabled={Boolean(editingAccountId)}
                options={SELF_OPERATED_PLATFORMS.map((p) => ({
                  value: p,
                  label: ownerPlatformLabel(p),
                }))}
                onValueChange={(val) => setAccountForm((f) => ({ ...f, platform: val }))}
              />
            </div>
            <div className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.accountTypeLabel')}</span>
              <UiSelect
                label={t('subsite.workspace.selfOperated.accountTypeLabel')}
                hideLabel
                value={accountForm.type}
                disabled={Boolean(editingAccountId)}
                options={SELF_OPERATED_TYPES.map((tp) => ({
                  value: tp,
                  label: accountTypeLabel(tp),
                }))}
                onValueChange={(val) => setAccountForm((f) => ({ ...f, type: val }))}
              />
            </div>
            <label className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.priorityLabel')}</span>
              <input
                type="number"
                className="input"
                value={accountForm.priority}
                onChange={(e) =>
                  setAccountForm((f) => ({ ...f, priority: Number(e.target.value) }))
                }
              />
            </label>
            <label className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.concurrencyLabel')}</span>
              <input
                type="number"
                min="1"
                className="input"
                value={accountForm.concurrency}
                onChange={(e) =>
                  setAccountForm((f) => ({ ...f, concurrency: Number(e.target.value) }))
                }
              />
            </label>
            <label className="subsite-field">
              <span>{t('subsite.workspace.selfOperated.upstreamRateLabel')}</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="input"
                value={accountForm.rate_multiplier}
                onChange={(e) =>
                  setAccountForm((f) => ({ ...f, rate_multiplier: Number(e.target.value) }))
                }
              />
            </label>
            {editingAccountId ? (
              <>
                <div className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.statusCol')}</span>
                  <UiSelect
                    label={t('subsite.workspace.selfOperated.statusCol')}
                    hideLabel
                    value={accountForm.status}
                    options={[
                      { value: 'active', label: t('subsite.common.active') },
                      { value: 'disabled', label: t('subsite.common.disabled') },
                    ]}
                    onValueChange={(val) => setAccountForm((f) => ({ ...f, status: val }))}
                  />
                </div>
                <div className="subsite-toggle-row">
                  <span>{t('subsite.workspace.selfOperated.schedulableLabel')}</span>
                  <UiSwitch
                    label={t('subsite.workspace.selfOperated.schedulableLabel')}
                    hideLabel
                    checked={accountForm.schedulable}
                    onCheckedChange={(v) => setAccountForm((f) => ({ ...f, schedulable: v }))}
                  />
                </div>
              </>
            ) : null}
          </div>

          <div className="subsite-soft-panel subsite-stack-sm">
            <strong>{t('subsite.workspace.selfOperated.credentialsSection')}</strong>
            {editingAccountId ? (
              <div className="subsite-muted-note">
                {t('subsite.workspace.selfOperated.editCredentialHint')}
              </div>
            ) : null}
            {accountForm.type === 'apikey' || accountForm.type === 'upstream' ? (
              <div className="subsite-form-grid">
                <label className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.credBaseUrlLabel')}</span>
                  <input
                    type="url"
                    className="input"
                    value={accountForm.base_url}
                    placeholder="https://api.example.com"
                    onChange={(e) => setAccountForm((f) => ({ ...f, base_url: e.target.value }))}
                  />
                </label>
                <label className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.credApiKeyLabel')}</span>
                  <input
                    type="password"
                    className="input"
                    value={accountForm.api_key}
                    onChange={(e) => setAccountForm((f) => ({ ...f, api_key: e.target.value }))}
                  />
                </label>
              </div>
            ) : null}
            {accountForm.type === 'oauth' || accountForm.type === 'setup-token' ? (
              <div className="subsite-form-grid">
                <label className="subsite-field subsite-span-full">
                  <span>{t('subsite.workspace.selfOperated.credAccessTokenLabel')}</span>
                  <input
                    type="password"
                    className="input"
                    value={accountForm.access_token}
                    onChange={(e) =>
                      setAccountForm((f) => ({ ...f, access_token: e.target.value }))
                    }
                  />
                </label>
                <label className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.credRefreshTokenLabel')}</span>
                  <input
                    type="password"
                    className="input"
                    value={accountForm.refresh_token}
                    onChange={(e) =>
                      setAccountForm((f) => ({ ...f, refresh_token: e.target.value }))
                    }
                  />
                </label>
                <label className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.credSessionKeyLabel')}</span>
                  <input
                    type="password"
                    className="input"
                    value={accountForm.session_key}
                    onChange={(e) =>
                      setAccountForm((f) => ({ ...f, session_key: e.target.value }))
                    }
                  />
                </label>
              </div>
            ) : null}
            {accountForm.type === 'bedrock' ? (
              <div className="subsite-form-grid">
                <label className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.credAwsRegionLabel')}</span>
                  <input
                    type="text"
                    className="input"
                    value={accountForm.region}
                    onChange={(e) => setAccountForm((f) => ({ ...f, region: e.target.value }))}
                  />
                </label>
                <div className="subsite-field">
                  <span>{t('subsite.workspace.selfOperated.credAuthModeLabel')}</span>
                  <UiSelect
                    label={t('subsite.workspace.selfOperated.credAuthModeLabel')}
                    hideLabel
                    value={accountForm.auth_mode}
                    options={[
                      { value: 'aksk', label: 'AK / SK' },
                      { value: 'apikey', label: 'API Key' },
                    ]}
                    onValueChange={(val) => setAccountForm((f) => ({ ...f, auth_mode: val }))}
                  />
                </div>
                {accountForm.auth_mode === 'apikey' ? (
                  <label className="subsite-field subsite-span-full">
                    <span>{t('subsite.workspace.selfOperated.credBedrockApiKeyLabel')}</span>
                    <input
                      type="password"
                      className="input"
                      value={accountForm.api_key}
                      onChange={(e) => setAccountForm((f) => ({ ...f, api_key: e.target.value }))}
                    />
                  </label>
                ) : (
                  <>
                    <label className="subsite-field">
                      <span>{t('subsite.workspace.selfOperated.credAccessKeyIdLabel')}</span>
                      <input
                        type="text"
                        className="input"
                        value={accountForm.access_key_id}
                        onChange={(e) =>
                          setAccountForm((f) => ({ ...f, access_key_id: e.target.value }))
                        }
                      />
                    </label>
                    <label className="subsite-field">
                      <span>{t('subsite.workspace.selfOperated.credSecretAccessKeyLabel')}</span>
                      <input
                        type="password"
                        className="input"
                        value={accountForm.secret_access_key}
                        onChange={(e) =>
                          setAccountForm((f) => ({ ...f, secret_access_key: e.target.value }))
                        }
                      />
                    </label>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </UiDialog>

      {/* ==================== Confirm Dialogs ==================== */}
      <UiDialog
        open={Boolean(pendingDeleteGroup)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteGroup(null)
        }}
        title={t('subsite.common.delete')}
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPendingDeleteGroup(null)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void confirmDeleteGroup()}>
              {t('subsite.common.confirm')}
            </button>
          </div>
        }
      >
        <p className="subsite-muted-note">
          {t('subsite.workspace.selfOperated.deleteGroupConfirm', {
            name: pendingDeleteGroup?.name || '',
          })}
        </p>
      </UiDialog>

      <UiDialog
        open={Boolean(pendingDeleteAccount)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteAccount(null)
        }}
        title={t('subsite.common.delete')}
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPendingDeleteAccount(null)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void confirmDeleteAccount()}
            >
              {t('subsite.common.confirm')}
            </button>
          </div>
        }
      >
        <p className="subsite-muted-note">
          {t('subsite.workspace.selfOperated.deleteAccountConfirm', {
            name: pendingDeleteAccount?.name || '',
          })}
        </p>
      </UiDialog>

      <UiDialog
        open={fundingFlipOpen}
        onOpenChange={setFundingFlipOpen}
        title={t('subsite.workspace.selfOperated.fundingModeFlipTitle')}
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setFundingFlipOpen(false)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setFundingFlipOpen(false)
                void submitSelfGroup()
              }}
            >
              {t('subsite.common.confirm')}
            </button>
          </div>
        }
      >
        <p className="subsite-muted-note">
          {t('subsite.workspace.selfOperated.fundingModeFlipMessage', {
            name: groupForm.name.trim(),
            from: fundingModeLabel(origFundingMode),
            to: fundingModeLabel(groupForm.self_operated_funding_mode),
          })}
        </p>
      </UiDialog>

      <UiDialog
        open={Boolean(pendingTabSwitch)}
        onOpenChange={(open) => {
          if (!open) setPendingTabSwitch(null)
        }}
        title={t('subsite.workspace.channels.unsavedSwitchTitle')}
        footer={
          <div className="subsite-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPendingTabSwitch(null)}
            >
              {t('subsite.common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                const target = pendingTabSwitch
                setPendingTabSwitch(null)
                if (target) switchTabImmediate(target)
              }}
            >
              {t('subsite.common.confirm')}
            </button>
          </div>
        }
      >
        <p className="subsite-muted-note">
          {t('subsite.workspace.channels.unsavedSwitchMessage', { count: dirtyGroups.length })}
        </p>
      </UiDialog>
    </div>
  )
}

export function SubsiteChannelsPage() {
  const { t } = useLocale()
  const refreshRef = useRef<(() => Promise<void>) | null>(null)
  const registerRefresh = useCallback((fn: () => Promise<void>) => {
    refreshRef.current = fn
  }, [])
  return (
    <SubsiteWorkspaceShell
      pageTitle={t('nav.subsiteChannels')}
      onRefresh={() => refreshRef.current?.()}
    >
      <SubsiteChannelsContent registerRefresh={registerRefresh} />
    </SubsiteWorkspaceShell>
  )
}
