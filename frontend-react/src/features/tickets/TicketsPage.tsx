/**
 * /tickets — 1:1 mirror of Vue TicketsView.vue (summary pills, categories, split desk, create/reply/close + IP whitelist).
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  ArrowLeft,
  MessageSquare,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { UiBadge, UiDrawer, UiPopconfirm, UiSkeleton, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlPagination } from '@/components/PearlPagination'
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
import {
  readStorageJson,
  readStorageString,
  removeStorageKey,
  writeStorageJson,
  writeStorageString,
} from '@/lib/persistence'

const TICKET_CREATE_DRAFT_KEY = 'ohlao:draft:ticket-create'
const ticketReplyDraftKey = (id: number) => `ohlao:draft:ticket-reply:${id}`

interface TicketCreateDraft {
  category: TicketCategory
  priority: TicketPriority
  subject: string
  body: string
  orderNo: string
  ipAddress: string
  ipNote: string
}

const EMPTY_TICKET_DRAFT: TicketCreateDraft = {
  category: 'billing',
  priority: 'normal',
  subject: '',
  body: '',
  orderNo: '',
  ipAddress: '',
  ipNote: '',
}

function isTicketCreateDraft(raw: unknown): raw is TicketCreateDraft {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return (
    typeof obj.subject === 'string' &&
    typeof obj.body === 'string' &&
    typeof obj.orderNo === 'string' &&
    typeof obj.ipAddress === 'string' &&
    typeof obj.ipNote === 'string'
  )
}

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

function getErrMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && (err as { message: unknown }).message) {
    return String((err as { message: unknown }).message)
  }
  return fallback
}

function TicketsContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const user = useAuthStore((s) => s.user)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const ticketEnabled = publicSettings?.ticket_enabled !== false
  const minBalance = Number(publicSettings?.ticket_min_balance ?? 0)
  const currentBalance = Number(user?.balance ?? 0)
  const belowMinBalance = minBalance > 0 && currentBalance < minBalance

  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '')
  const [categoryFilter, setCategoryFilter] = useState(() => searchParams.get('category') || '')
  const [search, setSearch] = useState(() => searchParams.get('q') || '')
  const [page, setPage] = useState(1)
  const [activeId, setActiveId] = useState<number | null>(() => {
    const raw = Number(searchParams.get('id'))
    return Number.isInteger(raw) && raw > 0 ? raw : null
  })
  const [replyText, setReplyText] = useState(() => {
    const raw = Number(searchParams.get('id'))
    return Number.isInteger(raw) && raw > 0 ? readStorageString('session', ticketReplyDraftKey(raw), '') : ''
  })
  const [replying, setReplying] = useState(false)
  const [closingTicket, setClosingTicket] = useState(false)
  const [deletingIpId, setDeletingIpId] = useState('')

  // Create / IP Whitelist drawer (draft persisted in sessionStorage across route switches)
  const savedDraft = useMemo(
    () => readStorageJson('session', TICKET_CREATE_DRAFT_KEY, EMPTY_TICKET_DRAFT, isTicketCreateDraft),
    [],
  )
  const [createOpen, setCreateOpen] = useState(false)
  const [createCategory, setCreateCategory] = useState<TicketCategory>(savedDraft.category || 'billing')
  const [createPriority, setCreatePriority] = useState<TicketPriority>(savedDraft.priority || 'normal')
  const [createSubject, setCreateSubject] = useState(savedDraft.subject)
  const [createBody, setCreateBody] = useState(savedDraft.body)
  const [createOrderNo, setCreateOrderNo] = useState(savedDraft.orderNo)
  const [ipAddress, setIpAddress] = useState(savedDraft.ipAddress)
  const [ipNote, setIpNote] = useState(savedDraft.ipNote)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const hasContent = Boolean(
      createSubject.trim() || createBody.trim() || createOrderNo.trim() || ipAddress.trim() || ipNote.trim(),
    )
    if (!hasContent) {
      removeStorageKey('session', TICKET_CREATE_DRAFT_KEY)
      return
    }
    writeStorageJson<TicketCreateDraft>('session', TICKET_CREATE_DRAFT_KEY, {
      category: createCategory,
      priority: createPriority,
      subject: createSubject,
      body: createBody,
      orderNo: createOrderNo,
      ipAddress,
      ipNote,
    })
  }, [createBody, createCategory, createOrderNo, createPriority, createSubject, ipAddress, ipNote])

  useEffect(() => {
    if (activeId == null) return
    writeStorageString('session', ticketReplyDraftKey(activeId), replyText)
  }, [activeId, replyText])

  useEffect(() => {
    const next = new URLSearchParams(searchParams)
    if (statusFilter) next.set('status', statusFilter)
    else next.delete('status')
    if (categoryFilter) next.set('category', categoryFilter)
    else next.delete('category')
    if (search.trim()) next.set('q', search.trim())
    else next.delete('q')
    if (activeId != null) next.set('id', String(activeId))
    else next.delete('id')
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [activeId, categoryFilter, search, searchParams, setSearchParams, statusFilter])

  const listPaneRef = useRef<HTMLDivElement | null>(null)
  const detailPaneRef = useRef<HTMLDivElement | null>(null)
  const chatListRef = useRef<HTMLDivElement | null>(null)
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    const qCat = searchParams.get('category')
    if (qCat === 'ip_whitelist') {
      setCategoryFilter('ip_whitelist')
      setPage(1)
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

  useEffect(() => {
    const el = chatListRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [activeTicket?.id, activeTicket?.messages?.length])

  useEffect(() => {
    const ta = replyTextareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(132, Math.max(54, ta.scrollHeight))}px`
  }, [replyText])

  function handleSelectTicket(id: number) {
    setActiveId(id)
    setReplyText(readStorageString('session', ticketReplyDraftKey(id), ''))
    if (typeof window !== 'undefined' && window.innerWidth <= 900) {
      window.requestAnimationFrame(() => {
        detailPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }
  }

  function handleBackToList() {
    setActiveId(null)
    window.requestAnimationFrame(() => {
      listPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function openCreate(cat: TicketCategory) {
    setCreateCategory(cat)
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
        removeStorageKey('session', TICKET_CREATE_DRAFT_KEY)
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
      setCreatePriority('normal')
      setCreateSubject('')
      setCreateBody('')
      setCreateOrderNo('')
      removeStorageKey('session', TICKET_CREATE_DRAFT_KEY)
      setCreateOpen(false)
      setActiveId(created.id)
      setReplyText('')
      await queryClient.invalidateQueries({ queryKey: ['user-tickets'] })
      toast.notify({ title: isZh ? '工单已提交' : 'Ticket created', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '提交失败' : 'Failed'), tone: 'danger' })
    } finally {
      setCreating(false)
    }
  }

  async function submitReply() {
    if (!activeId || !replyText.trim() || replying) return
    setReplying(true)
    try {
      await ticketsDomain.reply(activeId, { body: replyText.trim() })
      setReplyText('')
      removeStorageKey('session', ticketReplyDraftKey(activeId))
      await Promise.all([
        detailQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ['user-tickets'] }),
      ])
      window.requestAnimationFrame(() => {
        if (chatListRef.current) {
          chatListRef.current.scrollTop = chatListRef.current.scrollHeight
        }
      })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '发送回复失败' : 'Reply failed'), tone: 'danger' })
    } finally {
      setReplying(false)
    }
  }

  function handleReplySubmit(e: FormEvent) {
    e.preventDefault()
    void submitReply()
  }

  function handleReplyKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void submitReply()
    }
  }

  async function handleCloseTicket() {
    if (!activeId || closingTicket) return
    setClosingTicket(true)
    try {
      await ticketsDomain.close(activeId)
      await Promise.all([
        detailQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ['user-tickets'] }),
      ])
      toast.notify({ title: isZh ? '工单已关闭' : 'Ticket closed', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '关闭失败' : 'Close failed'), tone: 'danger' })
    } finally {
      setClosingTicket(false)
    }
  }

  async function handleDeleteIP(entryId: string) {
    if (deletingIpId) return
    setDeletingIpId(entryId)
    try {
      await ticketsDomain.deleteIPWhitelist(entryId)
      await ipWhitelistQuery.refetch()
      toast.notify({ title: isZh ? '白名单 IP 已移除' : 'IP removed from whitelist', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '删除失败' : 'Delete failed'), tone: 'danger' })
    } finally {
      setDeletingIpId('')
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
          <RefreshCw size={15} className={listQuery.isFetching ? 'animate-spin' : undefined} />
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
              onClick={() => {
                setCategoryFilter('')
                setPage(1)
              }}
            >
              {t('tickets.common.allCategories')}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`b3-pill${categoryFilter === cat ? ' is-active' : ''}`}
                onClick={() => {
                  setCategoryFilter(cat)
                  setPage(1)
                }}
              >
                {t(`tickets.categories.${cat}`)}
              </button>
            ))}
          </div>
        </div>

        {/* List Error, Empty, or Split Desk */}
        {listQuery.isError ? (
          <div className="pearl-account-surface pearl-account-error-state" role="alert">
            <span>{isZh ? '工单列表加载失败，请重试。' : 'Failed to load tickets. Please retry.'}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void listQuery.refetch()}>
              {t('common.tryAgain')}
            </button>
          </div>
        ) : !listQuery.isLoading && tickets.length === 0 && !activeTicket ? (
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
          <>
            <div className="pearl-account-surface tickets-split-surface">
              <div className="pearl-split-desk is-flush tickets-split-shell">
                <div ref={listPaneRef} className="tickets-list-pane">
                  {tickets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`tickets-list-item${activeId === item.id ? ' is-active' : ''}`}
                      aria-current={activeId === item.id ? 'true' : undefined}
                      onClick={() => handleSelectTicket(item.id)}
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

                <div ref={detailPaneRef} className="tickets-detail-pane">
                  {activeId != null && detailQuery.isLoading ? (
                    <div className="b3-pad b3-stack">
                      <UiSkeleton variant="lines" lines={2} />
                      <UiSkeleton variant="block" height={72} />
                      <UiSkeleton variant="block" height={72} />
                    </div>
                  ) : activeId != null && detailQuery.isError ? (
                    <div className="tickets-detail-empty" role="alert">
                      <AlertCircle size={22} aria-hidden="true" />
                      <p>{isZh ? '工单详情加载失败' : 'Failed to load ticket details'}</p>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void detailQuery.refetch()}
                      >
                        {t('common.tryAgain')}
                      </button>
                    </div>
                  ) : !activeTicket ? (
                    <div className="tickets-detail-empty">
                      <MessageSquare size={26} aria-hidden="true" />
                      <p>
                        {isZh ? '点击左侧工单查看详情与对话记录' : 'Select a ticket to inspect conversation'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="b3-between b3-pad" style={{ borderBottom: '1px solid var(--border)' }}>
                        <div className="b3-row" style={{ gap: 10, minWidth: 0 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm tickets-mobile-back"
                            onClick={handleBackToList}
                          >
                            <ArrowLeft size={14} />
                            <span>{isZh ? '返回列表' : 'Back'}</span>
                          </button>
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: 'var(--fs-title)', overflowWrap: 'anywhere' }}>
                              {activeTicket.subject}
                            </strong>
                            <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                              {activeTicket.ticket_no} · {t(`tickets.categories.${activeTicket.category}`)}
                            </p>
                          </div>
                        </div>
                        {activeTicket.status !== 'closed' && (
                          closingTicket ? (
                            <button type="button" className="btn btn-secondary btn-sm" disabled>
                              {isZh ? '关闭中…' : 'Closing…'}
                            </button>
                          ) : (
                            <UiPopconfirm
                              tone="danger"
                              title={isZh ? '确认关闭此工单？' : 'Close this ticket?'}
                              description={
                                isZh
                                  ? '关闭后将无法继续在此工单内回复。'
                                  : 'You will no longer be able to reply after closing.'
                              }
                              confirmLabel={isZh ? '确认关闭' : 'Close Ticket'}
                              cancelLabel={t('common.cancel')}
                              loading={closingTicket}
                              disabled={closingTicket}
                              onConfirm={() => void handleCloseTicket()}
                              trigger={
                                <button type="button" className="btn btn-secondary btn-sm">
                                  {isZh ? '关闭工单' : 'Close Ticket'}
                                </button>
                              }
                            />
                          )
                        )}
                      </div>
                      <div ref={chatListRef} className="b3-chat-list" style={{ flex: 1 }}>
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
                          onSubmit={handleReplySubmit}
                          className="tickets-reply-bar b3-pad"
                          style={{ borderTop: '1px solid var(--border)' }}
                        >
                          <textarea
                            ref={replyTextareaRef}
                            rows={2}
                            className="input tickets-reply-textarea"
                            value={replyText}
                            placeholder={
                              isZh ? '输入回复内容…（Ctrl/⌘ + Enter 发送）' : 'Write a reply… (Ctrl/⌘ + Enter to send)'
                            }
                            onKeyDown={handleReplyKeyDown}
                            onChange={(e) => setReplyText(e.target.value)}
                          />
                          <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={replying || !replyText.trim()}
                          >
                            <Send size={14} />
                            {replying ? t('common.saving') : isZh ? '发送' : 'Send'}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {listQuery.data && listQuery.data.total > 0 && (
              <PearlPagination
                page={listQuery.data.page}
                pageSize={listQuery.data.page_size}
                total={listQuery.data.total}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>

      {/* Create Ticket / IP Whitelist Right Drawer */}
      <UiDrawer
        side="right"
        open={createOpen}
        onOpenChange={(next) => {
          if (!next && creating) return
          setCreateOpen(next)
        }}
        preventClose={creating}
        title={
          createCategory === 'ip_whitelist'
            ? t('tickets.ipWhitelist.actionButton')
            : t('tickets.user.newTicket')
        }
        description={
          createCategory === 'ip_whitelist'
            ? isZh
              ? '管理您的固定出口 IP 白名单与自动配额。'
              : 'Manage whitelisted egress IPs and auto-approval slots.'
            : isZh
              ? '详细描述问题以便客服团队快速定位处理。'
              : 'Describe your issue so our support team can respond promptly.'
        }
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="tickets-drawer-form"
              className="btn btn-primary"
              disabled={
                creating ||
                (createCategory === 'ip_whitelist'
                  ? !ipAddress.trim()
                  : !createSubject.trim() || !createBody.trim())
              }
            >
              {creating ? t('common.saving') : isZh ? '提交' : 'Submit'}
            </button>
          </div>
        }
      >
        <form id="tickets-drawer-form" onSubmit={(e) => void handleCreateSubmit(e)} className="b3-stack">
          {createCategory === 'ip_whitelist' ? (
            <>
              {ipWhitelistQuery.data && (
                <div className="b3-soft-box b3-stack" style={{ fontSize: 'var(--fs-sm)', gap: 8 }}>
                  <div className="b3-between">
                    <div>
                      {isZh ? '当前出口 IP：' : 'Current IP: '}
                      <strong className="font-mono">{ipWhitelistQuery.data.current_client_ip}</strong>
                    </div>
                    {ipWhitelistQuery.data.current_client_ip ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setIpAddress(ipWhitelistQuery.data!.current_client_ip)}
                      >
                        {isZh ? '一键填入当前 IP' : 'Use current IP'}
                      </button>
                    ) : null}
                  </div>
                  <div style={{ color: 'var(--muted)' }}>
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
                  <strong style={{ fontSize: 'var(--fs-sm)' }}>
                    {isZh ? '已登记白名单 IP' : 'Registered Whitelist IPs'}
                  </strong>
                  {(ipWhitelistQuery.data?.entries ?? []).map((entry) => (
                    <div key={entry.id} className="b3-between b3-soft-box" style={{ fontSize: 'var(--fs-sm)' }}>
                      <div className="b3-row" style={{ gap: 8 }}>
                        <span className="font-mono">{entry.ip}</span>
                        <UiBadge
                          variant="dot"
                          tone={
                            entry.status === 'approved'
                              ? 'success'
                              : entry.status === 'pending'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {entry.status}
                        </UiBadge>
                      </div>
                      {deletingIpId === entry.id ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled
                          aria-label={isZh ? '删除中' : 'Deleting'}
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : (
                        <UiPopconfirm
                          tone="danger"
                          title={isZh ? `移除白名单 IP ${entry.ip}？` : `Remove IP ${entry.ip}?`}
                          description={
                            isZh ? '移除后该 IP 将失去白名单放行权限。' : 'This IP will no longer be whitelisted.'
                          }
                          confirmLabel={isZh ? '移除' : 'Remove'}
                          cancelLabel={t('common.cancel')}
                          loading={deletingIpId === entry.id}
                          disabled={Boolean(deletingIpId)}
                          onConfirm={() => void handleDeleteIP(entry.id)}
                          trigger={
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--danger)' }}
                              aria-label={isZh ? `移除白名单 IP ${entry.ip}` : `Remove IP ${entry.ip}`}
                              title={isZh ? '移除' : 'Remove'}
                            >
                              <Trash2 size={13} />
                            </button>
                          }
                        />
                      )}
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
                  rows={5}
                  required
                  className="input"
                  value={createBody}
                  onChange={(e) => setCreateBody(e.target.value)}
                />
              </div>
            </>
          )}
        </form>
      </UiDrawer>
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
