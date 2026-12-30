/**
 * /tickets — 1:1 mirror of Vue TicketsView.vue (summary pills, categories, split desk, create/reply/close + IP whitelist).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, MessageSquare, Plus, Receipt, RefreshCw, Send, ShieldCheck, Trash2 } from 'lucide-react'
import { UiBadge, UiDialog, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlSelect } from '@/components/PearlSelect'
import {
  ticketsDomain,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '@/api/domains/tickets'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/lib/format'

const CATEGORIES: TicketCategory[] = [
  'billing',
  'api_error',
  'account',
  'subsite',
  'invoice',
  'ip_whitelist',
  'other',
]

function statusTone(status: TicketStatus): 'success' | 'warning' | 'neutral' | 'accent' {
  if (status === 'waiting_user') return 'warning'
  if (status === 'resolved') return 'success'
  if (status === 'open' || status === 'in_progress') return 'accent'
  return 'neutral'
}

function TicketsContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()

  const user = useAuthStore((s) => s.user)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const ticketEnabled = publicSettings?.ticket_enabled !== false
  const minBalance = Number(publicSettings?.ticket_min_balance ?? 0)
  const currentBalance = Number(user?.balance ?? 0)
  const belowMinBalance = minBalance > 0 && currentBalance < minBalance

  const [statusFilter, setStatusFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState(() => searchParams.get('category') || '')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [replyText, setReplyText] = useState('')
  const [replying, setReplying] = useState(false)

  // Create modal
  const [createOpen, setCreateOpen] = useState(false)
  const [createCategory, setCreateCategory] = useState<TicketCategory>('billing')
  const [createPriority, setCreatePriority] = useState<TicketPriority>('normal')
  const [createSubject, setCreateSubject] = useState('')
  const [createBody, setCreateBody] = useState('')
  const [createOrderNo, setCreateOrderNo] = useState('')
  const [ipAddress, setIpAddress] = useState('')
  const [ipNote, setIpNote] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const qCat = searchParams.get('category')
    if (qCat === 'ip_whitelist') {
      setCategoryFilter('ip_whitelist')
    }
  }, [searchParams])

  const listQuery = useQuery({
    queryKey: ['user-tickets', page, statusFilter, categoryFilter, search],
    queryFn: ({ signal }) =>
      ticketsDomain.list(
        {
          page,
          page_size: 20,
          status: statusFilter || undefined,
          category: categoryFilter || undefined,
          search: search.trim() || undefined,
        },
        signal,
      ),
  })

  const detailQuery = useQuery({
    queryKey: ['user-ticket-detail', activeId],
    enabled: activeId != null,
    queryFn: ({ signal }) => ticketsDomain.get(activeId!, signal),
  })

  const ipWhitelistQuery = useQuery({
    queryKey: ['user-ip-whitelist'],
    enabled: createOpen && createCategory === 'ip_whitelist',
    queryFn: ({ signal }) => ticketsDomain.getIPWhitelist(signal),
  })

  const tickets = listQuery.data?.items ?? []
  const summary = listQuery.data?.summary
  const activeTicket = detailQuery.data

  function openCreate(cat: TicketCategory) {
    setCreateCategory(cat)
    setCreatePriority('normal')
    setCreateSubject('')
    setCreateBody('')
    setCreateOrderNo('')
    setIpAddress('')
    setIpNote('')
    setCreateOpen(true)
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault()
    if (creating) return
    setCreating(true)
    try {
      if (createCategory === 'ip_whitelist') {
        await ticketsDomain.submitIPWhitelist({
          ip: ipAddress.trim(),
          note: ipNote.trim() || undefined,
        })
        await ipWhitelistQuery.refetch()
        setIpAddress('')
        setIpNote('')
        toast.notify({ title: isZh ? 'IP 白名单申请已提交' : 'IP whitelist submitted', tone: 'success' })
        setCreateOpen(false)
        return
      }
      const created = await ticketsDomain.create({
        category: createCategory,
        priority: createPriority,
        subject: createSubject.trim(),
        body: createBody.trim(),
        related_order_no: createOrderNo.trim() || undefined,
      })
      setCreateOpen(false)
      setActiveId(created.id)
      await queryClient.invalidateQueries({ queryKey: ['user-tickets'] })
      toast.notify({ title: isZh ? '工单已提交' : 'Ticket created', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Failed',
        tone: 'danger',
      })
    } finally {
      setCreating(false)
    }
  }

  async function handleReply(e: FormEvent) {
    e.preventDefault()
    if (!activeId || !replyText.trim() || replying) return
    setReplying(true)
    try {
      await ticketsDomain.reply(activeId, { body: replyText.trim() })
      setReplyText('')
      await Promise.all([
        detailQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ['user-tickets'] }),
      ])
    } catch {
      toast.notify({ title: isZh ? '发送回复失败' : 'Reply failed', tone: 'danger' })
    } finally {
      setReplying(false)
    }
  }

  async function handleCloseTicket() {
    if (!activeId) return
    try {
      await ticketsDomain.close(activeId)
      await Promise.all([
        detailQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ['user-tickets'] }),
      ])
      toast.notify({ title: isZh ? '工单已关闭' : 'Ticket closed', tone: 'success' })
    } catch {
      toast.notify({ title: isZh ? '关闭失败' : 'Close failed', tone: 'danger' })
    }
  }

  const headerActions = useMemo(
    () => (
      <div className="b3-row">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={listQuery.isFetching}
          onClick={() => void listQuery.refetch()}
        >
          <RefreshCw size={15} />
          <span>{t('tickets.common.refresh')}</span>
        </button>
        {ticketEnabled && (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              data-testid="ticket-ip-whitelist-action"
              onClick={() => openCreate('ip_whitelist')}
            >
              <ShieldCheck size={15} />
              <span>{t('tickets.ipWhitelist.actionButton')}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={belowMinBalance}
              onClick={() => openCreate('invoice')}
            >
              <Receipt size={15} />
              <span>{t('tickets.invoice.actionButton')}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={belowMinBalance}
              onClick={() => openCreate('billing')}
            >
              <Plus size={15} />
              <span>{t('tickets.user.newTicket')}</span>
            </button>
          </>
        )}
      </div>
    ),
    [belowMinBalance, listQuery, t, ticketEnabled],
  )

  return (
    <PearlAccountPage title={t('tickets.user.title')} actions={headerActions}>
      <div className="b3-stack">
        {ticketEnabled && belowMinBalance && (
          <div className="pearl-callout pearl-callout--warning b3-between" data-testid="ticket-min-balance-banner">
            <div className="b3-row">
              <AlertCircle size={16} />
              <span style={{ fontSize: 'var(--fs-body)' }}>
                {t('tickets.user.minBalanceBanner', {
                  min: `$${minBalance.toFixed(2)}`,
                  current: `$${currentBalance.toFixed(2)}`,
                })}
              </span>
            </div>
            <PlaneLink to="/purchase" className="btn btn-secondary btn-sm">
              {t('tickets.user.goRecharge')}
            </PlaneLink>
          </div>
        )}

        {/* Filter bar */}
        <div className="pearl-account-surface b3-pad b3-stack" style={{ gap: 10 }}>
          <div className="b3-between">
            <div className="b3-row" data-testid="user-tickets-summary-pills">
              <button
                type="button"
                className={`b3-pill${statusFilter === '' ? ' is-active' : ''}`}
                onClick={() => {
                  setStatusFilter('')
                  setPage(1)
                }}
              >
                {t('tickets.statuses.all')} <strong>{summary?.total ?? tickets.length}</strong>
              </button>
              <button
                type="button"
                className={`b3-pill${statusFilter === 'waiting_user' ? ' is-active' : ''}`}
                onClick={() => {
                  setStatusFilter('waiting_user')
                  setPage(1)
                }}
              >
                {t('tickets.statuses.waiting_user')} <strong>{summary?.waiting_user ?? 0}</strong>
              </button>
              <button
                type="button"
                className={`b3-pill${statusFilter === 'active' ? ' is-active' : ''}`}
                onClick={() => {
                  setStatusFilter('active')
                  setPage(1)
                }}
              >
                {t('tickets.statuses.in_progress')}{' '}
                <strong>{(summary?.open ?? 0) + (summary?.in_progress ?? 0)}</strong>
              </button>
              <button
                type="button"
                className={`b3-pill${statusFilter === 'resolved_group' ? ' is-active' : ''}`}
                onClick={() => {
                  setStatusFilter('resolved_group')
                  setPage(1)
                }}
              >
                {t('tickets.statuses.resolved')}{' '}
                <strong>{(summary?.resolved ?? 0) + (summary?.closed ?? 0)}</strong>
              </button>
            </div>
            <input
              type="search"
              className="input"
              style={{ minWidth: 220 }}
              value={search}
              placeholder={t('tickets.common.searchPlaceholder')}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <div className="b3-row" data-testid="ticket-filter-categories">
            <button
              type="button"
              className={`b3-pill${categoryFilter === '' ? ' is-active' : ''}`}
              onClick={() => setCategoryFilter('')}
            >
              {t('tickets.common.allCategories')}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`b3-pill${categoryFilter === cat ? ' is-active' : ''}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {t(`tickets.categories.${cat}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Empty or Split Desk */}
        {!listQuery.isLoading && tickets.length === 0 && !activeTicket ? (
          <div className="pearl-account-surface pearl-empty-cta" style={{ minHeight: 280 }}>
            <MessageSquare size={24} style={{ color: 'var(--muted)' }} />
            <p style={{ fontSize: 'var(--fs-md)', fontWeight: 500 }}>{t('tickets.user.empty')}</p>
            <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{t('tickets.user.emptyHint')}</p>
            {ticketEnabled && (
              <div className="pearl-empty-cta-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={belowMinBalance}
                  onClick={() => openCreate('billing')}
                >
                  <Plus size={15} />
                  {t('tickets.user.newTicket')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => openCreate('ip_whitelist')}
                >
                  <ShieldCheck size={15} />
                  {t('tickets.ipWhitelist.actionButton')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="pearl-account-surface tickets-split-surface">
            <div className="pearl-split-desk is-flush tickets-split-shell">
              <div className="tickets-list-pane">
                {tickets.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '13px 16px',
                      border: 0,
                      borderBottom: '1px solid var(--border)',
                      background: activeId === item.id ? 'var(--accent-soft)' : 'transparent',
                      cursor: 'pointer',
                    }}
                    onClick={() => setActiveId(item.id)}
                  >
                    <div className="b3-between">
                      <span className="font-mono" style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                        {item.ticket_no}
                      </span>
                      <UiBadge variant="dot" tone={statusTone(item.status)}>
                        {t(`tickets.statuses.${item.status}`)}
                      </UiBadge>
                    </div>
                    <div style={{ fontWeight: 550, marginTop: 5, fontSize: 'var(--fs-body)' }}>{item.subject}</div>
                    <div className="b3-between" style={{ marginTop: 5, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      <span>
                        {t(`tickets.categories.${item.category}`) === `tickets.categories.${item.category}`
                          ? t('tickets.categories.other')
                          : t(`tickets.categories.${item.category}`)}
                      </span>
                      <span>{formatDateTime(item.updated_at)}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="tickets-detail-pane">
                {!activeTicket ? (
                  <div className="tickets-detail-empty">
                    <MessageSquare size={26} aria-hidden="true" />
                    <p>
                      {isZh ? '点击左侧工单查看详情与对话记录' : 'Select a ticket to inspect conversation'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="b3-between b3-pad" style={{ borderBottom: '1px solid var(--border)' }}>
                      <div>
                        <strong style={{ fontSize: 'var(--fs-title)' }}>{activeTicket.subject}</strong>
                        <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                          {activeTicket.ticket_no} · {t(`tickets.categories.${activeTicket.category}`)}
                        </p>
                      </div>
                      {activeTicket.status !== 'closed' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void handleCloseTicket()}
                        >
                          {isZh ? '关闭工单' : 'Close Ticket'}
                        </button>
                      )}
                    </div>
                    <div className="b3-chat-list" style={{ flex: 1 }}>
                      {(activeTicket.messages ?? []).map((msg) => (
                        <div
                          key={msg.id}
                          className={`b3-chat-msg${msg.sender_role === 'user' ? ' is-user' : ''}`}
                        >
                          <div className="b3-between" style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', marginBottom: 4 }}>
                            <strong>{msg.sender_name || msg.sender_role}</strong>
                            <span>{formatDateTime(msg.created_at)}</span>
                          </div>
                          <div style={{ fontSize: 'var(--fs-body)', whiteSpace: 'pre-wrap' }}>{msg.body}</div>
                        </div>
                      ))}
                    </div>
                    {activeTicket.status !== 'closed' && (
                      <form
                        onSubmit={(e) => void handleReply(e)}
                        className="b3-row b3-pad"
                        style={{ borderTop: '1px solid var(--border)' }}
                      >
                        <input
                          type="text"
                          className="input"
                          style={{ flex: 1 }}
                          value={replyText}
                          placeholder={isZh ? '输入回复内容…' : 'Write a reply…'}
                          onChange={(e) => setReplyText(e.target.value)}
                        />
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={replying || !replyText.trim()}
                        >
                          <Send size={14} />
                          {isZh ? '发送' : 'Send'}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Ticket / IP Whitelist Modal */}
      <UiDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={
          createCategory === 'ip_whitelist'
            ? t('tickets.ipWhitelist.actionButton')
            : t('tickets.user.newTicket')
        }
      >
        <form onSubmit={(e) => void handleCreateSubmit(e)} className="b3-stack">
          {createCategory === 'ip_whitelist' ? (
            <>
              {ipWhitelistQuery.data && (
                <div className="b3-soft-box" style={{ fontSize: 'var(--fs-sm)' }}>
                  <div>
                    {isZh ? '当前出口 IP：' : 'Current IP: '}
                    <strong className="font-mono">{ipWhitelistQuery.data.current_client_ip}</strong>
                  </div>
                  <div style={{ color: 'var(--muted)', marginTop: 4 }}>
                    {isZh
                      ? `剩余自动配额 ${ipWhitelistQuery.data.remaining_auto_slots} / 上限 ${ipWhitelistQuery.data.max_slots_per_user}`
                      : `Auto slots left: ${ipWhitelistQuery.data.remaining_auto_slots} / ${ipWhitelistQuery.data.max_slots_per_user}`}
                  </div>
                </div>
              )}
              <div className="b3-field">
                <label>IP / CIDR *</label>
                <input
                  type="text"
                  required
                  className="input font-mono"
                  placeholder="1.2.3.4"
                  value={ipAddress}
                  onChange={(e) => setIpAddress(e.target.value)}
                />
              </div>
              <div className="b3-field">
                <label>{isZh ? '备注' : 'Note'}</label>
                <input
                  type="text"
                  className="input"
                  value={ipNote}
                  onChange={(e) => setIpNote(e.target.value)}
                />
              </div>
              {(ipWhitelistQuery.data?.entries ?? []).length > 0 && (
                <div className="b3-stack" style={{ gap: 6 }}>
                  {(ipWhitelistQuery.data?.entries ?? []).map((entry) => (
                    <div key={entry.id} className="b3-between b3-soft-box" style={{ fontSize: 'var(--fs-sm)' }}>
                      <span className="font-mono">
                        {entry.ip} ({entry.status})
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          void ticketsDomain
                            .deleteIPWhitelist(entry.id)
                            .then(() => ipWhitelistQuery.refetch())
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="b3-grid-2">
                <div className="b3-field">
                  <label>{isZh ? '工单分类' : 'Category'}</label>
                  <PearlSelect
                    value={createCategory}
                    ariaLabel={isZh ? '工单分类' : 'Category'}
                    style={{ width: '100%' }}
                    options={CATEGORIES.filter((c) => c !== 'ip_whitelist').map((c) => ({
                      value: c,
                      label: t(`tickets.categories.${c}`),
                    }))}
                    onChange={(val) => setCreateCategory(val as TicketCategory)}
                  />
                </div>
                <div className="b3-field">
                  <label>{isZh ? '优先级' : 'Priority'}</label>
                  <PearlSelect
                    value={createPriority}
                    ariaLabel={isZh ? '优先级' : 'Priority'}
                    style={{ width: '100%' }}
                    options={[
                      { value: 'low', label: t('tickets.priorities.low') },
                      { value: 'normal', label: t('tickets.priorities.normal') },
                      { value: 'high', label: t('tickets.priorities.high') },
                      { value: 'urgent', label: t('tickets.priorities.urgent') },
                    ]}
                    onChange={(val) => setCreatePriority(val as TicketPriority)}
                  />
                </div>
              </div>
              <div className="b3-field">
                <label>{isZh ? '工单标题' : 'Subject'} *</label>
                <input
                  type="text"
                  required
                  className="input"
                  value={createSubject}
                  onChange={(e) => setCreateSubject(e.target.value)}
                />
              </div>
              <div className="b3-field">
                <label>{isZh ? '关联订单号 (可选)' : 'Related Order No (optional)'}</label>
                <input
                  type="text"
                  className="input font-mono"
                  value={createOrderNo}
                  onChange={(e) => setCreateOrderNo(e.target.value)}
                />
              </div>
              <div className="b3-field">
                <label>{isZh ? '问题描述' : 'Description'} *</label>
                <textarea
                  rows={4}
                  required
                  className="input"
                  value={createBody}
                  onChange={(e) => setCreateBody(e.target.value)}
                />
              </div>
            </>
          )}
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? t('common.saving') : isZh ? '提交' : 'Submit'}
            </button>
          </div>
        </form>
      </UiDialog>
    </PearlAccountPage>
  )
}

export function TicketsPage() {
  return (
    <PearlWorkspaceShell>
      <TicketsContent />
    </PearlWorkspaceShell>
  )
}
