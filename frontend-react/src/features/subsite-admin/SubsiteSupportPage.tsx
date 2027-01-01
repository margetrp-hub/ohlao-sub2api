import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowUpRight, CheckCircle2, LockKeyhole, Plus, Send, Trash2 } from 'lucide-react'
import { UiBadge, UiDialog, UiSegmentedControl, UiSelect, UiSwitch, useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import {
  subsiteAdminDomain,
  type SubsiteAnnouncementItem,
  type SubsiteAuditLogItem,
} from '@/api/domains/subsiteAdmin'
import type { SupportTicket, TicketStatus, TicketSummary } from '@/api/domains/tickets'
import {
  SubsiteWorkspaceShell,
  extractErrorText,
  formatSubsiteDateTime,
  useSubsiteWorkspace,
} from './SubsiteWorkspaceShell'

type SupportSubTab = 'announcements' | 'tickets' | 'audit'

interface QuickReplyTemplate {
  id: string
  labelZh: string
  labelEn: string
  bodyZh: string
  bodyEn: string
  categories?: string[]
  resolveOnApply?: boolean
}

const QUICK_REPLIES: QuickReplyTemplate[] = [
  {
    id: 'billing-credited',
    labelZh: '已核实到账',
    labelEn: 'Order Credited',
    bodyZh: '您好，该笔订单已为您核实并处理到账，请刷新页面查看最新账户余额。如仍有疑问欢迎随时回复。',
    bodyEn: 'Hello, we have verified your order and credited the balance. Please refresh to check.',
    categories: ['billing'],
    resolveOnApply: true,
  },
  {
    id: 'billing-refunded',
    labelZh: '已处理退款',
    labelEn: 'Refund Processed',
    bodyZh: '您好，已为您核实并处理退款/额度退回，请查看账户余额或原支付渠道到账情况。',
    bodyEn: 'Hello, your refund has been processed. Please check your account or original payment channel.',
    categories: ['billing', 'other'],
    resolveOnApply: true,
  },
  {
    id: 'api-recovered',
    labelZh: '通道已恢复',
    labelEn: 'Channel Recovered',
    bodyZh: '您好，对应上游通道波动已为您切换并恢复正常，请重新发起请求测试观察。',
    bodyEn: 'Hello, the upstream channel fluctuation has been resolved. Please retry your request.',
    categories: ['api_error'],
    resolveOnApply: true,
  },
  {
    id: 'resolved-general',
    labelZh: '已处理完毕',
    labelEn: 'Resolved',
    bodyZh: '您好，您反馈的问题已处理完毕，请刷新重试确认。如有其他需要请随时联系我们。',
    bodyEn: 'Hello, your issue has been resolved. Please refresh and verify.',
    resolveOnApply: true,
  },
  {
    id: 'need-details',
    labelZh: '请补充信息',
    labelEn: 'Need Details',
    bodyZh: '您好，麻烦补充一下具体的报错截图、发生时间或相关订单号 / Request ID，方便我们第一时间为您定位处理。',
    bodyEn: 'Hello, could you share the screenshot, timestamp, or order/request ID so we can investigate?',
    resolveOnApply: false,
  },
  {
    id: 'checking-now',
    labelZh: '正在核查中',
    labelEn: 'Investigating',
    bodyZh: '您好，已收到您的反馈，我们正在加紧核查处理中，有进展会第一时间在此回复您。',
    bodyEn: 'Hello, we have received your ticket and are investigating now.',
    resolveOnApply: false,
  },
]

function getQuickReplies(category?: string): QuickReplyTemplate[] {
  if (!category) return QUICK_REPLIES.slice(0, 6)
  const matched = QUICK_REPLIES.filter((r) => r.categories?.includes(category))
  const general = QUICK_REPLIES.filter((r) => !r.categories)
  const rest = QUICK_REPLIES.filter((r) => r.categories && !r.categories.includes(category))
  return [...matched, ...general, ...rest].slice(0, 6)
}

function ticketStatusTone(status: TicketStatus): 'warning' | 'accent' | 'success' | 'neutral' {
  if (status === 'open') return 'warning'
  if (status === 'in_progress' || status === 'waiting_user') return 'accent'
  if (status === 'resolved') return 'success'
  return 'neutral'
}

function SubsiteSupportContent({
  registerRefresh,
}: {
  registerRefresh: (fn: () => Promise<void>) => void
}) {
  const { t, locale } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const { overview, isReadOnly, loadOverview, announcementStatusLabel, announcementNotifyLabel } =
    useSubsiteWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get('tab')
  const initialTab: SupportSubTab =
    rawTab === 'tickets' || rawTab === 'audit' ? rawTab : 'announcements'
  const [subTab, setSubTab] = useState<SupportSubTab>(initialTab)
  const [saving, setSaving] = useState(false)

  // Announcements
  const [announcements, setAnnouncements] = useState<SubsiteAnnouncementItem[]>([])
  const [annLoading, setAnnLoading] = useState(false)
  const [annDialogOpen, setAnnDialogOpen] = useState(false)
  const [editingAnnId, setEditingAnnId] = useState<number | null>(null)
  const [annForm, setAnnForm] = useState({
    title: '',
    content: '',
    status: 'active',
    notify_mode: 'silent',
  })
  const [pendingDeleteAnn, setPendingDeleteAnn] = useState<SubsiteAnnouncementItem | null>(null)

  // Tickets
  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [ticketSummary, setTicketSummary] = useState<TicketSummary>({
    total: 0,
    open: 0,
    in_progress: 0,
    waiting_user: 0,
    resolved: 0,
    closed: 0,
    unread: 0,
  })
  const [ticketLoading, setTicketLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [ticketSubmitting, setTicketSubmitting] = useState(false)
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null)
  const [ticketScope, setTicketScope] = useState<'active' | 'history'>('active')
  const [ticketStatusFilter, setTicketStatusFilter] = useState('')
  const [ticketUnreadOnly, setTicketUnreadOnly] = useState(false)
  const [ticketSearch, setTicketSearch] = useState('')
  const [replyBody, setReplyBody] = useState('')
  const [replyInternal, setReplyInternal] = useState(false)
  const [replyNextStatus, setReplyNextStatus] = useState<TicketStatus | ''>('waiting_user')
  const [escalateOpen, setEscalateOpen] = useState(false)
  const [escalateNote, setEscalateNote] = useState('')
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<SubsiteAuditLogItem[]>([])
  const [auditLoading, setAuditLoading] = useState(false)

  const quickReplies = useMemo(() => getQuickReplies(activeTicket?.category), [activeTicket?.category])

  const loadAnnouncements = useCallback(async () => {
    setAnnLoading(true)
    try {
      const res = await subsiteAdminDomain.listAnnouncements({ page: 1, page_size: 30 })
      setAnnouncements(res.items || [])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to load announcements'),
      })
    } finally {
      setAnnLoading(false)
    }
  }, [toast])

  const selectTicket = useCallback(
    async (id: number) => {
      setDetailLoading(true)
      try {
        const detail = await subsiteAdminDomain.getTicket(id)
        setActiveTicket(detail)
        setReplyBody('')
        setReplyInternal(false)
        setReplyNextStatus('waiting_user')
        setTickets((prev) =>
          prev.map((item) => (item.id === id ? { ...item, staff_unread: false } : item)),
        )
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Failed to load ticket detail'),
        })
      } finally {
        setDetailLoading(false)
      }
    },
    [toast],
  )

  const loadTickets = useCallback(
    async (opts?: {
      scope?: 'active' | 'history'
      status?: string
      unread?: boolean
      search?: string
      autoSelect?: boolean
    }) => {
      setTicketLoading(true)
      const scope = opts?.scope ?? ticketScope
      const status = opts?.status !== undefined ? opts.status : ticketStatusFilter
      const unread = opts?.unread !== undefined ? opts.unread : ticketUnreadOnly
      const search = (opts?.search !== undefined ? opts.search : ticketSearch).trim()
      try {
        const res = await subsiteAdminDomain.listTickets({
          page: 1,
          page_size: 20,
          scope,
          status: status || undefined,
          unread: unread || undefined,
          search: search || undefined,
        })
        const items = res.items || []
        setTickets(items)
        if (res.summary) setTicketSummary(res.summary)
        if (opts?.autoSelect && items.length > 0) {
          const preferred =
            items.find((i) => i.staff_unread && i.status !== 'closed') ||
            items.find((i) => i.status === 'open' || i.status === 'in_progress') ||
            items[0]
          if (preferred) void selectTicket(preferred.id)
        }
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Failed to load tickets'),
        })
      } finally {
        setTicketLoading(false)
      }
    },
    [selectTicket, ticketScope, ticketSearch, ticketStatusFilter, ticketUnreadOnly, toast],
  )

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true)
    try {
      const res = await subsiteAdminDomain.listAuditLogs({ page: 1, page_size: 30 })
      setAuditLogs(res.items || [])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to load audit logs'),
      })
    } finally {
      setAuditLoading(false)
    }
  }, [toast])

  const loadTab = useCallback(
    async (tab: SupportSubTab) => {
      if (tab === 'announcements') await loadAnnouncements()
      else if (tab === 'tickets') await loadTickets({ autoSelect: !activeTicket })
      else await loadAuditLogs()
    },
    [activeTicket, loadAnnouncements, loadAuditLogs, loadTickets],
  )

  const bootedRef = useRef(false)
  useEffect(() => {
    if (!overview || bootedRef.current) return
    bootedRef.current = true
    void loadTab(subTab)
  }, [loadTab, overview, subTab])

  useEffect(() => {
    registerRefresh(async () => {
      const data = await loadOverview(true)
      if (data) await loadTab(subTab)
    })
  }, [loadOverview, loadTab, registerRefresh, subTab])

  const switchTab = (tab: SupportSubTab) => {
    setSubTab(tab)
    const next = new URLSearchParams(searchParams)
    if (tab === 'announcements') next.delete('tab')
    else next.set('tab', tab)
    setSearchParams(next, { replace: true })
    void loadTab(tab)
  }

  // Announcements actions
  const openAnnDialog = (ann?: SubsiteAnnouncementItem) => {
    if (ann) {
      setEditingAnnId(ann.id)
      setAnnForm({
        title: ann.title,
        content: ann.content,
        status: ann.status,
        notify_mode: ann.notify_mode,
      })
    } else {
      setEditingAnnId(null)
      setAnnForm({ title: '', content: '', status: 'active', notify_mode: 'silent' })
    }
    setAnnDialogOpen(true)
  }

  const saveAnnouncement = async () => {
    setSaving(true)
    try {
      const payload = {
        title: annForm.title.trim(),
        content: annForm.content.trim(),
        status: annForm.status,
        notify_mode: annForm.notify_mode,
      }
      if (editingAnnId) {
        await subsiteAdminDomain.updateAnnouncement(editingAnnId, payload)
      } else {
        await subsiteAdminDomain.createAnnouncement(payload)
      }
      setAnnDialogOpen(false)
      toast.notify({ tone: 'success', title: t('subsite.workspace.announcements.saved') })
      await loadAnnouncements()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to save announcement'),
      })
    } finally {
      setSaving(false)
    }
  }

  const confirmDeleteAnn = async () => {
    const ann = pendingDeleteAnn
    if (!ann) return
    setPendingDeleteAnn(null)
    const prev = announcements
    setAnnouncements((list) => list.filter((item) => item.id !== ann.id))
    try {
      await subsiteAdminDomain.deleteAnnouncement(ann.id)
      toast.notify({ tone: 'success', title: t('subsite.workspace.announcements.deleted') })
    } catch (err) {
      setAnnouncements(prev)
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to delete announcement'),
      })
    }
  }

  // Ticket actions
  const changeStatus = async (status: TicketStatus, targetId?: number, skipUndo = false) => {
    const ticketId = targetId ?? activeTicket?.id
    if (!ticketId) return
    const prevStatus = activeTicket && activeTicket.id === ticketId ? activeTicket.status : undefined
    setTicketSubmitting(true)
    try {
      await subsiteAdminDomain.updateTicketStatus(ticketId, status)
      toast.notify({
        tone: 'success',
        title: skipUndo
          ? isZh
            ? '已撤销工单状态变更'
            : 'Reverted ticket status'
          : t('tickets.admin.updateSuccess'),
        ...(skipUndo || !prevStatus || prevStatus === status
          ? {}
          : {
              undoLabel: isZh ? '撤销' : 'Undo',
              onUndo: () => {
                void changeStatus(prevStatus, ticketId, true)
              },
            }),
      })
      await Promise.all([selectTicket(ticketId), loadTickets()])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to update status'),
      })
    } finally {
      setTicketSubmitting(false)
    }
  }

  const sendReply = async (overrideStatus?: TicketStatus) => {
    if (!activeTicket || !replyBody.trim()) return
    setTicketSubmitting(true)
    try {
      await subsiteAdminDomain.replyTicket(activeTicket.id, {
        body: replyBody.trim(),
        is_internal_note: replyInternal,
        next_status: overrideStatus ?? (replyNextStatus || undefined),
      })
      toast.notify({ tone: 'success', title: t('tickets.user.replySuccess') })
      await Promise.all([selectTicket(activeTicket.id), loadTickets()])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to send reply'),
      })
    } finally {
      setTicketSubmitting(false)
    }
  }

  const confirmEscalate = async () => {
    if (!activeTicket) return
    setTicketSubmitting(true)
    try {
      await subsiteAdminDomain.escalateTicket(activeTicket.id, escalateNote.trim())
      setEscalateOpen(false)
      setEscalateNote('')
      toast.notify({ tone: 'success', title: t('tickets.workspace.escalateSuccess') })
      await Promise.all([selectTicket(activeTicket.id), loadTickets()])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to escalate ticket'),
      })
    } finally {
      setTicketSubmitting(false)
    }
  }

  if (!overview) return null

  return (
    <div className="subsite-stack">
      <div className="subsite-between">
        <UiSegmentedControl
          value={subTab}
          label={t('nav.subsiteSupport')}
          options={[
            { value: 'announcements', label: t('subsite.workspace.tabs.announcements') },
            {
              value: 'tickets',
              label: `${t('nav.tickets')}${ticketSummary.unread > 0 ? ` (${ticketSummary.unread})` : ''}`,
            },
            { value: 'audit', label: t('subsite.workspace.tabs.audit') },
          ]}
          onValueChange={(v) => switchTab(v as SupportSubTab)}
        />
      </div>

      {/* ==================== Tab 1: Announcements ==================== */}
      {subTab === 'announcements' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-section-head">
            <div>
              <h2>{t('subsite.workspace.tabs.announcements')}</h2>
              <p>
                {overview.subsite.show_main_announcements
                  ? t('subsite.workspace.announcements.mainSyncOn')
                  : t('subsite.workspace.announcements.mainSyncOff')}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isReadOnly}
              onClick={() => openAnnDialog()}
            >
              <Plus size={14} />
              <span>{t('subsite.workspace.announcements.createBtn')}</span>
            </button>
          </div>

          <div className="b3-table-wrap">
            <table className="b3-table">
              <thead>
                <tr>
                  <th>{t('subsite.workspace.announcements.titleLabel')}</th>
                  <th>{t('subsite.workspace.announcements.statusLabel')}</th>
                  <th>{t('subsite.workspace.announcements.notifyModeLabel')}</th>
                  <th>{t('subsite.common.time')}</th>
                  <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {announcements.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                      {annLoading ? t('subsite.common.loading') : t('subsite.common.empty')}
                    </td>
                  </tr>
                ) : (
                  announcements.map((ann) => (
                    <tr key={ann.id}>
                      <td data-cell="primary" data-label={t('subsite.workspace.announcements.titleLabel')}>
                        <strong>{ann.title}</strong>
                        <div className="subsite-muted-note">
                          {ann.content.slice(0, 90)}
                          {ann.content.length > 90 ? '…' : ''}
                        </div>
                      </td>
                      <td data-label={t('subsite.workspace.announcements.statusLabel')}>
                        <UiBadge tone={ann.status === 'active' ? 'success' : 'neutral'}>
                          {announcementStatusLabel(ann.status)}
                        </UiBadge>
                      </td>
                      <td data-label={t('subsite.workspace.announcements.notifyModeLabel')}>
                        {announcementNotifyLabel(ann.notify_mode)}
                      </td>
                      <td data-label={t('subsite.common.time')} className="b3-mono">
                        {formatSubsiteDateTime(ann.updated_at || ann.created_at)}
                      </td>
                      <td data-cell="actions" data-label={t('subsite.common.actions')}>
                        <div className="b3-key-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly}
                            onClick={() => openAnnDialog(ann)}
                          >
                            {t('subsite.workspace.announcements.editBtn')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isReadOnly}
                            onClick={() => setPendingDeleteAnn(ann)}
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

      {/* ==================== Tab 2: Subsite Tickets ==================== */}
      {subTab === 'tickets' ? (
        <div className="subsite-stack">
          <div className="subsite-inline-actions">
            <button
              type="button"
              className={`btn btn-sm ${!ticketStatusFilter && !ticketUnreadOnly ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setTicketStatusFilter('')
                setTicketUnreadOnly(false)
                void loadTickets({ status: '', unread: false })
              }}
            >
              {t('subsite.common.all')} ({ticketSummary.total})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${ticketStatusFilter === 'open' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                const next = ticketStatusFilter === 'open' ? '' : 'open'
                setTicketScope('active')
                setTicketUnreadOnly(false)
                setTicketStatusFilter(next)
                void loadTickets({ scope: 'active', status: next, unread: false })
              }}
            >
              {t('tickets.statuses.open')} ({ticketSummary.open})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${ticketStatusFilter === 'in_progress' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                const next = ticketStatusFilter === 'in_progress' ? '' : 'in_progress'
                setTicketScope('active')
                setTicketUnreadOnly(false)
                setTicketStatusFilter(next)
                void loadTickets({ scope: 'active', status: next, unread: false })
              }}
            >
              {t('tickets.statuses.in_progress')} ({ticketSummary.in_progress})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${ticketUnreadOnly ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                const next = !ticketUnreadOnly
                setTicketScope('active')
                setTicketStatusFilter('')
                setTicketUnreadOnly(next)
                void loadTickets({ scope: 'active', status: '', unread: next })
              }}
            >
              {isZh ? '未读' : 'Unread'} ({ticketSummary.unread})
            </button>
            <UiSegmentedControl
              size="sm"
              value={ticketScope}
              label={isZh ? '工单范围' : 'Ticket scope'}
              options={[
                { value: 'active', label: isZh ? '处理中' : 'Active' },
                { value: 'history', label: isZh ? '历史归档' : 'History' },
              ]}
              onValueChange={(v) => {
                const nextScope = v === 'history' ? 'history' : 'active'
                setTicketScope(nextScope)
                setActiveTicket(null)
                void loadTickets({
                  scope: nextScope,
                  status: nextScope === 'history' ? '' : ticketStatusFilter,
                  unread: false,
                  autoSelect: true,
                })
              }}
            />
          </div>

          <div className="subsite-tickets-split">
            <aside className="pearl-account-surface subsite-pad subsite-stack-sm">
              <div className="subsite-inline-form">
                <input
                  type="search"
                  className="input"
                  value={ticketSearch}
                  placeholder={isZh ? '搜索工单号 / 主题 / 邮箱...' : 'Search tickets...'}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void loadTickets()
                  }}
                />
              </div>

              <div className="subsite-ticket-list">
                {tickets.length === 0 ? (
                  <p className="subsite-muted-note">
                    {ticketLoading ? t('subsite.common.loading') : t('subsite.common.empty')}
                  </p>
                ) : (
                  tickets.map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      className={`subsite-ticket-row${activeTicket?.id === tk.id ? ' is-active' : ''}`}
                      onClick={() => void selectTicket(tk.id)}
                    >
                      <div className="subsite-between">
                        <span className="b3-mono" style={{ fontSize: 11.5 }}>
                          {tk.ticket_no}
                        </span>
                        <UiBadge tone={ticketStatusTone(tk.status)}>
                          {t(`tickets.statuses.${tk.status}`)}
                        </UiBadge>
                      </div>
                      <strong style={{ fontSize: 13 }}>{tk.subject}</strong>
                      <div className="subsite-between subsite-muted-note">
                        <span>{tk.user_email || `#${tk.user_id ?? ''}`}</span>
                        {tk.staff_unread ? <UiBadge tone="warning">NEW</UiBadge> : null}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </aside>

            <section className="pearl-account-surface subsite-pad subsite-stack">
              {detailLoading ? (
                <p className="subsite-muted-note">{t('subsite.common.loading')}</p>
              ) : !activeTicket ? (
                <p className="subsite-muted-note">
                  {isZh ? '请从左侧选择一条工单查看详情并回复' : 'Select a ticket to view and reply'}
                </p>
              ) : (
                <>
                  <div className="subsite-section-head">
                    <div>
                      <h2>{activeTicket.subject}</h2>
                      <p className="b3-mono">
                        {activeTicket.ticket_no} · {activeTicket.user_email || '—'} ·{' '}
                        {formatSubsiteDateTime(activeTicket.created_at)}
                      </p>
                    </div>
                    <div className="subsite-inline-actions">
                      <UiBadge tone={ticketStatusTone(activeTicket.status)}>
                        {t(`tickets.statuses.${activeTicket.status}`)}
                      </UiBadge>
                      {activeTicket.status !== 'resolved' && activeTicket.status !== 'closed' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={isReadOnly || ticketSubmitting}
                          onClick={() => void changeStatus('resolved')}
                        >
                          <CheckCircle2 size={13} />
                          <span>{t('tickets.statuses.resolved')}</span>
                        </button>
                      ) : null}
                      {activeTicket.handler_scope !== 'admin' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={isReadOnly || ticketSubmitting}
                          onClick={() => {
                            setEscalateNote('')
                            setEscalateOpen(true)
                          }}
                        >
                          <ArrowUpRight size={13} />
                          <span>{isZh ? '升级至主站' : 'Escalate'}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="subsite-msg-list">
                    {(activeTicket.messages || []).map((msg) => (
                      <div
                        key={msg.id}
                        className={`subsite-msg-bubble${msg.is_internal_note ? ' is-internal' : ''}`}
                      >
                        <div className="subsite-between" style={{ marginBottom: 4 }}>
                          <strong style={{ fontSize: 12 }}>
                            {msg.is_internal_note ? <LockKeyhole size={12} /> : null}{' '}
                            {msg.sender_name || msg.sender_email || msg.sender_role}
                          </strong>
                          <span className="subsite-muted-note b3-mono">
                            {formatSubsiteDateTime(msg.created_at)}
                          </span>
                        </div>
                        <div>{msg.body}</div>
                      </div>
                    ))}
                  </div>

                  {/* Quick reply templates */}
                  <div className="subsite-inline-actions">
                    {quickReplies.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isReadOnly}
                        onClick={() => {
                          setReplyBody(isZh ? tpl.bodyZh : tpl.bodyEn)
                          if (tpl.resolveOnApply && !replyInternal) {
                            setReplyNextStatus('resolved')
                          }
                          replyTextareaRef.current?.focus()
                        }}
                      >
                        {isZh ? tpl.labelZh : tpl.labelEn}
                      </button>
                    ))}
                  </div>

                  <div className="subsite-stack-sm">
                    <textarea
                      ref={replyTextareaRef}
                      rows={3}
                      className="input"
                      value={replyBody}
                      disabled={isReadOnly}
                      placeholder={isZh ? '输入回复内容或内部备注...' : 'Write a reply or internal note...'}
                      onChange={(e) => setReplyBody(e.target.value)}
                    />
                    <div className="subsite-between">
                      <div className="subsite-inline-actions">
                        <UiSwitch
                          label={isZh ? '仅站内内部备注' : 'Internal note only'}
                          checked={replyInternal}
                          disabled={isReadOnly}
                          onCheckedChange={(v) => {
                            setReplyInternal(v)
                            setReplyNextStatus(v ? '' : 'waiting_user')
                          }}
                        />
                        {!replyInternal ? (
                          <UiSelect
                            label={isZh ? '回复后工单状态' : 'Next ticket status'}
                            hideLabel
                            style={{ width: 'auto' }}
                            value={replyNextStatus}
                            disabled={isReadOnly}
                            options={[
                              { value: 'waiting_user', label: t('tickets.statuses.waiting_user') },
                              { value: 'in_progress', label: t('tickets.statuses.in_progress') },
                              { value: 'resolved', label: t('tickets.statuses.resolved') },
                            ]}
                            onValueChange={(val) => setReplyNextStatus(val as TicketStatus | '')}
                          />
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isReadOnly || ticketSubmitting || !replyBody.trim()}
                        onClick={() => void sendReply()}
                      >
                        <Send size={13} />
                        <span>{isZh ? '发送回复' : 'Send Reply'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {/* ==================== Tab 3: Audit Logs ==================== */}
      {subTab === 'audit' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="b3-table-wrap">
            <table className="b3-table">
              <thead>
                <tr>
                  <th>{t('subsite.common.action')}</th>
                  <th>{t('subsite.common.target')}</th>
                  <th>IP</th>
                  <th>{t('subsite.common.time')}</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                      {auditLoading ? t('subsite.common.loading') : t('subsite.common.empty')}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td data-cell="primary" data-label={t('subsite.common.action')}>
                        <strong>{log.action}</strong>
                        {log.actor_email ? (
                          <div className="subsite-muted-note">{log.actor_email}</div>
                        ) : null}
                      </td>
                      <td data-label={t('subsite.common.target')} className="b3-mono">
                        {log.target_type} #{log.target_id}
                      </td>
                      <td data-label="IP" className="b3-mono">
                        {log.ip || '—'}
                      </td>
                      <td data-label={t('subsite.common.time')} className="b3-mono">
                        {formatSubsiteDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* ==================== Dialog: Announcement Create/Edit ==================== */}
      <UiDialog
        open={annDialogOpen}
        onOpenChange={setAnnDialogOpen}
        title={
          editingAnnId
            ? t('subsite.workspace.announcements.editBtn')
            : t('subsite.workspace.announcements.createBtn')
        }
      >
        <div className="subsite-stack-sm">
          <label className="subsite-field">
            <span>{t('subsite.workspace.announcements.titleLabel')}</span>
            <input
              type="text"
              className="input"
              value={annForm.title}
              onChange={(e) => setAnnForm((f) => ({ ...f, title: e.target.value }))}
            />
          </label>
          <div className="subsite-form-grid">
            <div className="subsite-field">
              <span>{t('subsite.workspace.announcements.statusLabel')}</span>
              <UiSelect
                label={t('subsite.workspace.announcements.statusLabel')}
                hideLabel
                value={annForm.status}
                options={[
                  { value: 'active', label: t('subsite.workspace.announcements.statusActive') },
                  { value: 'draft', label: t('subsite.workspace.announcements.statusDraft') },
                  { value: 'archived', label: t('subsite.workspace.announcements.statusArchived') },
                ]}
                onValueChange={(val) => setAnnForm((f) => ({ ...f, status: val }))}
              />
            </div>
            <div className="subsite-field">
              <span>{t('subsite.workspace.announcements.notifyModeLabel')}</span>
              <UiSelect
                label={t('subsite.workspace.announcements.notifyModeLabel')}
                hideLabel
                value={annForm.notify_mode}
                options={[
                  { value: 'silent', label: t('subsite.workspace.announcements.notifySilent') },
                  { value: 'popup', label: t('subsite.workspace.announcements.notifyPopup') },
                ]}
                onValueChange={(val) => setAnnForm((f) => ({ ...f, notify_mode: val }))}
              />
            </div>
          </div>
          <label className="subsite-field">
            <span>{t('subsite.workspace.announcements.contentLabel')}</span>
            <textarea
              rows={5}
              className="input"
              value={annForm.content}
              onChange={(e) => setAnnForm((f) => ({ ...f, content: e.target.value }))}
            />
          </label>
        </div>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setAnnDialogOpen(false)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || !annForm.title.trim() || !annForm.content.trim()}
            onClick={() => void saveAnnouncement()}
          >
            {t('subsite.common.save')}
          </button>
        </div>
      </UiDialog>

      {/* ==================== Dialog: Escalate Ticket ==================== */}
      <UiDialog
        open={escalateOpen}
        onOpenChange={setEscalateOpen}
        title={isZh ? '升级工单至主站超管' : 'Escalate Ticket to Main Admin'}
      >
        <label className="subsite-field">
          <span>{isZh ? '升级说明（可选）' : 'Escalation note (optional)'}</span>
          <textarea
            rows={3}
            className="input"
            value={escalateNote}
            onChange={(e) => setEscalateNote(e.target.value)}
          />
        </label>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEscalateOpen(false)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={ticketSubmitting}
            onClick={() => void confirmEscalate()}
          >
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>

      {/* ==================== Confirm: Delete Announcement ==================== */}
      <UiDialog
        open={Boolean(pendingDeleteAnn)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteAnn(null)
        }}
        title={t('subsite.common.delete')}
      >
        <p className="subsite-muted-note">
          {t('subsite.workspace.announcements.deleteConfirm', {
            title: pendingDeleteAnn?.title || '',
          })}
        </p>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPendingDeleteAnn(null)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmDeleteAnn()}>
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>
    </div>
  )
}

export function SubsiteSupportPage() {
  const { t } = useLocale()
  const refreshRef = useRef<(() => Promise<void>) | null>(null)
  const registerRefresh = useCallback((fn: () => Promise<void>) => {
    refreshRef.current = fn
  }, [])
  return (
    <SubsiteWorkspaceShell
      pageTitle={t('nav.subsiteSupport')}
      onRefresh={() => refreshRef.current?.()}
    >
      <SubsiteSupportContent registerRefresh={registerRefresh} />
    </SubsiteWorkspaceShell>
  )
}
