/**
 * /batch-image (alias /docs/batch-image) — 1:1 mirror of Vue BatchImageGuideView.vue.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, BookOpen, Download, KeyRound, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react'
import {
  UiBadge,
  UiDrawer,
  UiPopconfirm,
  UiPopover,
  UiSkeleton,
  useToast,
} from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { readStorageJson, removeStorageKey, writeStorageJson } from '@/lib/persistence'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlSelect } from '@/components/PearlSelect'
import { batchImageDomain, saveBlob, type BatchImageJob } from '@/api/domains/batchImage'
import { keysDomain } from '@/api/domains/keys'

function getErrMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && (err as { message: unknown }).message) {
    return String((err as { message: unknown }).message)
  }
  return fallback
}

function jobStatusMeta(
  status: string,
  isZh: boolean,
): { label: string; tone: 'success' | 'warning' | 'danger' | 'accent' | 'neutral' } {
  const s = (status || '').toLowerCase()
  if (s === 'queued') return { label: isZh ? '排队中' : 'Queued', tone: 'warning' }
  if (s === 'running') return { label: isZh ? '生成中' : 'Running', tone: 'accent' }
  if (s === 'completed') return { label: isZh ? '已完成' : 'Completed', tone: 'success' }
  if (s === 'failed') return { label: isZh ? '失败' : 'Failed', tone: 'danger' }
  if (s === 'cancelled') return { label: isZh ? '已取消' : 'Cancelled', tone: 'neutral' }
  return { label: status || '—', tone: 'neutral' }
}

const BATCH_IMAGE_DRAFT_KEY = 'ohlao:draft:batch-image'

interface BatchImageDraft {
  selectedKeyId: number
  taskName: string
  model: string
  aspectRatio: string
  imageSize: string
  promptsText: string
}

const EMPTY_BATCH_DRAFT: BatchImageDraft = {
  selectedKeyId: 0,
  taskName: '',
  model: '',
  aspectRatio: '1:1',
  imageSize: '1K',
  promptsText: '',
}

function isBatchImageDraft(raw: unknown): raw is BatchImageDraft {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return (
    typeof obj.selectedKeyId === 'number' &&
    typeof obj.taskName === 'string' &&
    typeof obj.model === 'string' &&
    typeof obj.aspectRatio === 'string' &&
    typeof obj.imageSize === 'string' &&
    typeof obj.promptsText === 'string'
  )
}

function BatchImageContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()

  const savedDraft = useMemo(
    () => readStorageJson('session', BATCH_IMAGE_DRAFT_KEY, EMPTY_BATCH_DRAFT, isBatchImageDraft),
    [],
  )
  const [selectedKeyId, setSelectedKeyId] = useState<number>(savedDraft.selectedKeyId)
  const [statusFilter, setStatusFilter] = useState('')
  const [taskNameFilter, setTaskNameFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [detailJob, setDetailJob] = useState<BatchImageJob | null>(null)

  // Action busy locks
  const [downloadingId, setDownloadingId] = useState('')
  const [cancellingId, setCancellingId] = useState('')
  const [deletingId, setDeletingId] = useState('')

  // Create form (persisted in sessionStorage so prompts survive accidental closes/refreshes)
  const [taskName, setTaskName] = useState(savedDraft.taskName)
  const [model, setModel] = useState(savedDraft.model)
  const [aspectRatio, setAspectRatio] = useState(savedDraft.aspectRatio || '1:1')
  const [imageSize, setImageSize] = useState(savedDraft.imageSize || '1K')
  const [promptsText, setPromptsText] = useState(savedDraft.promptsText)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!taskName.trim() && !promptsText.trim() && !selectedKeyId && !model) {
      removeStorageKey('session', BATCH_IMAGE_DRAFT_KEY)
      return
    }
    writeStorageJson<BatchImageDraft>('session', BATCH_IMAGE_DRAFT_KEY, {
      selectedKeyId,
      taskName,
      model,
      aspectRatio,
      imageSize,
      promptsText,
    })
  }, [aspectRatio, imageSize, model, promptsText, selectedKeyId, taskName])

  const keysQuery = useQuery({
    queryKey: ['batch-image-keys'],
    queryFn: ({ signal }) => keysDomain.list(1, 50, { status: 'active' }, signal),
  })

  const keys = keysQuery.data?.items ?? []
  useEffect(() => {
    if (keys.length > 0 && !keys.some((k) => k.id === selectedKeyId)) {
      setSelectedKeyId(keys[0].id)
    }
  }, [keys, selectedKeyId])

  const activeKey = useMemo(() => keys.find((k) => k.id === selectedKeyId), [keys, selectedKeyId])

  const modelsQuery = useQuery({
    queryKey: ['batch-image-models', activeKey?.id],
    enabled: Boolean(activeKey?.key),
    queryFn: () => batchImageDomain.listModels(activeKey!.key),
  })

  const jobsQuery = useQuery({
    queryKey: ['batch-image-jobs', activeKey?.id, statusFilter, taskNameFilter],
    enabled: Boolean(activeKey?.key),
    refetchInterval: (q) =>
      (q.state.data?.data ?? []).some((j) => j.status === 'queued' || j.status === 'running')
        ? 5000
        : false,
    queryFn: () =>
      batchImageDomain.listJobs(activeKey!.key, {
        limit: 30,
        status: statusFilter || undefined,
        taskName: taskNameFilter.trim() || undefined,
      }),
  })

  const detailItemsQuery = useQuery({
    queryKey: ['batch-image-items', activeKey?.id, detailJob?.id],
    enabled: Boolean(activeKey?.key && detailJob?.id),
    queryFn: () => batchImageDomain.listItems(activeKey!.key, detailJob!.id),
  })

  const models = modelsQuery.data?.data ?? []
  useEffect(() => {
    if (models.length > 0 && !model) setModel(models[0].id)
  }, [model, models])

  const promptLines = useMemo(
    () =>
      promptsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [promptsText],
  )

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!activeKey?.key || !model || promptLines.length === 0 || submitting) return
    setSubmitting(true)
    try {
      await batchImageDomain.submitJob(
        activeKey.key,
        {
          model,
          task_name: taskName.trim() || undefined,
          aspect_ratio: aspectRatio,
          image_size: imageSize,
          items: promptLines.map((prompt, idx) => ({ custom_id: `item-${idx + 1}`, prompt })),
        },
        `batch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      )
      setCreateOpen(false)
      setTaskName('')
      setPromptsText('')
      await jobsQuery.refetch()
      toast.notify({ title: isZh ? '批量出图任务已提交' : 'Batch job submitted', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '提交任务失败' : 'Submit failed'), tone: 'danger' })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDownloadZip(job: BatchImageJob) {
    if (!activeKey?.key || downloadingId) return
    setDownloadingId(job.id)
    try {
      const blob = await batchImageDomain.downloadZip(activeKey.key, job.id)
      saveBlob(blob, `${job.task_name || job.id}.zip`)
      toast.notify({ title: isZh ? 'ZIP 打包下载已开始' : 'ZIP download started', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '下载 ZIP 失败' : 'Download failed'), tone: 'danger' })
    } finally {
      setDownloadingId('')
    }
  }

  async function handleCancelJob(job: BatchImageJob) {
    if (!activeKey?.key || cancellingId) return
    setCancellingId(job.id)
    try {
      await batchImageDomain.cancelJob(activeKey.key, job.id)
      await jobsQuery.refetch()
      toast.notify({ title: isZh ? '任务已取消' : 'Job cancelled', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '取消任务失败' : 'Cancel failed'), tone: 'danger' })
    } finally {
      setCancellingId('')
    }
  }

  async function handleDeleteJob(job: BatchImageJob) {
    if (!activeKey?.key || deletingId) return
    setDeletingId(job.id)
    try {
      await batchImageDomain.deleteRecord(activeKey.key, job.id)
      if (detailJob?.id === job.id) setDetailJob(null)
      await jobsQuery.refetch()
      toast.notify({ title: isZh ? '任务记录已删除' : 'Job record deleted', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '删除记录失败' : 'Delete failed'), tone: 'danger' })
    } finally {
      setDeletingId('')
    }
  }

  const jobs = jobsQuery.data?.data ?? []

  const actions = useMemo(
    () => (
      <div className="b3-row">
        <UiPopover
          label={t('batchImage.actions.usageGuide')}
          align="end"
          trigger={
            <button type="button" className="btn btn-secondary">
              <BookOpen size={15} />
              {t('batchImage.actions.usageGuide')}
            </button>
          }
        >
          <div style={{ maxWidth: 320, fontSize: 'var(--fs-sm)', lineHeight: 1.6, color: 'var(--muted)' }}>
            <strong style={{ display: 'block', color: 'var(--text)', marginBottom: 6 }}>
              {t('batchImage.actions.usageGuide')}
            </strong>
            <p style={{ margin: 0 }}>
              {isZh
                ? '批量生图接口兼容异步任务队列：POST /v1/images/batches 提交提示词数组，轮询 GET /v1/images/batches/:id 获取进度，完成后通过 /download 打包下载 ZIP。'
                : 'Submit prompt arrays to POST /v1/images/batches with your API key, poll GET /v1/images/batches/:id, and download the ZIP via /download once completed.'}
            </p>
          </div>
        </UiPopover>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={jobsQuery.isFetching || !activeKey}
          aria-label={isZh ? '刷新批量任务列表' : 'Refresh batch jobs'}
          title={isZh ? '刷新' : 'Refresh'}
          onClick={() => void jobsQuery.refetch()}
        >
          <RefreshCw size={15} className={jobsQuery.isFetching ? 'animate-spin' : undefined} />
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!activeKey}
          onClick={() => setCreateOpen(true)}
        >
          <Plus size={15} />
          {t('batchImage.actions.createJob')}
        </button>
      </div>
    ),
    [activeKey, isZh, jobsQuery, t],
  )

  return (
    <PearlAccountPage title={t('batchImageGuide.title')} actions={actions}>
      <div className="b3-stack">
        {!keysQuery.isLoading && keys.length === 0 && (
          <div className="pearl-callout pearl-callout--warning b3-between" role="status">
            <div className="b3-row" style={{ gap: 8 }}>
              <KeyRound size={16} />
              <span style={{ fontSize: 'var(--fs-body)' }}>
                {isZh
                  ? '您还没有可用的 API Key，创建后即可提交批量生图任务。'
                  : 'You have no active API keys yet. Create one to start submitting batch image jobs.'}
              </span>
            </div>
            <PlaneLink to="/keys" className="btn btn-primary btn-sm">
              {isZh ? '前往创建 API Key' : 'Create API Key'}
            </PlaneLink>
          </div>
        )}

        <div className="pearl-account-surface b3-pad b3-row">
          <input
            type="search"
            className="input"
            style={{ flex: '1 1 200px' }}
            placeholder={t('batchImage.filters.searchTaskName')}
            value={taskNameFilter}
            onChange={(e) => setTaskNameFilter(e.target.value)}
          />
          <PearlSelect
            value={String(selectedKeyId)}
            ariaLabel={isZh ? '选择 API Key' : 'Select API key'}
            options={
              keys.length === 0
                ? [{ value: '0', label: isZh ? '暂无可用 API Key' : 'No active API keys' }]
                : keys.map((k) => ({ value: String(k.id), label: k.name }))
            }
            onChange={(val) => setSelectedKeyId(Number(val))}
          />
          <PearlSelect
            value={statusFilter}
            ariaLabel={isZh ? '任务状态' : 'Job status'}
            options={[
              { value: '', label: isZh ? '全部状态' : 'All statuses' },
              { value: 'queued', label: isZh ? '排队中' : 'Queued' },
              { value: 'running', label: isZh ? '生成中' : 'Running' },
              { value: 'completed', label: isZh ? '已完成' : 'Completed' },
              { value: 'failed', label: isZh ? '失败' : 'Failed' },
              { value: 'cancelled', label: isZh ? '已取消' : 'Cancelled' },
            ]}
            onChange={(val) => setStatusFilter(val)}
          />
        </div>

        <div className="pearl-account-surface">
          {jobsQuery.isLoading ? (
            <p style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>{t('common.loading')}</p>
          ) : jobsQuery.isError ? (
            <div className="pearl-account-error-state" role="alert">
              <span>{isZh ? '批量任务列表加载失败，请重试。' : 'Failed to load batch jobs.'}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void jobsQuery.refetch()}>
                {t('common.tryAgain')}
              </button>
            </div>
          ) : jobs.length === 0 ? (
            <p style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>
              {isZh ? '暂无批量生图任务' : 'No batch image jobs yet'}
            </p>
          ) : (
            <div className="b3-table-wrap">
              <table className="b3-table">
                <thead>
                  <tr>
                    <th>{isZh ? '任务名 / ID' : 'Task / ID'}</th>
                    <th>{isZh ? '模型' : 'Model'}</th>
                    <th>{isZh ? '状态' : 'Status'}</th>
                    <th>{isZh ? '成功 / 失败 / 总数' : 'OK / Fail / Total'}</th>
                    <th>{isZh ? '费用' : 'Cost'}</th>
                    <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => {
                    const st = jobStatusMeta(job.status, isZh)
                    return (
                      <tr key={job.id}>
                        <td data-cell="primary" data-label={isZh ? '任务名 / ID' : 'Task / ID'}>
                          <button
                            type="button"
                            className="points-text"
                            style={{ marginInline: 0, padding: 0 }}
                            onClick={() => setDetailJob(job)}
                          >
                            {job.task_name || job.id}
                          </button>
                        </td>
                        <td
                          className="font-mono"
                          style={{ fontSize: 'var(--fs-sm)' }}
                          data-label={isZh ? '模型' : 'Model'}
                        >
                          {job.model}
                        </td>
                        <td data-label={isZh ? '状态' : 'Status'}>
                          <UiBadge variant="dot" tone={st.tone}>
                            {st.label}
                          </UiBadge>
                        </td>
                        <td className="font-mono" data-label={isZh ? '成功 / 失败 / 总数' : 'OK / Fail / Total'}>
                          {job.success_count} / {job.fail_count} / {job.item_count}
                        </td>
                        <td className="font-mono" data-label={isZh ? '费用' : 'Cost'}>
                          ${(job.actual_cost ?? job.estimated_cost ?? 0).toFixed(4)}
                        </td>
                        <td style={{ textAlign: 'right' }} data-cell="actions" data-label={t('common.actions')}>
                          <div className="b3-row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                            {job.status === 'completed' && !job.output_deleted_at && activeKey && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={downloadingId === job.id}
                                aria-label={isZh ? `下载 ${job.task_name || job.id} ZIP` : `Download ${job.task_name || job.id} ZIP`}
                                title={isZh ? '下载 ZIP' : 'Download ZIP'}
                                onClick={() => void handleDownloadZip(job)}
                              >
                                <Download size={13} />
                                {downloadingId === job.id ? (isZh ? '下载中…' : 'Downloading…') : null}
                              </button>
                            )}
                            {(job.status === 'queued' || job.status === 'running') && activeKey && (
                              cancellingId === job.id ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled
                                  aria-label={isZh ? '取消中' : 'Cancelling'}
                                >
                                  <XCircle size={13} />
                                </button>
                              ) : (
                                <UiPopconfirm
                                  tone="danger"
                                  title={isZh ? '取消此批量任务？' : 'Cancel this batch job?'}
                                  description={
                                    isZh
                                      ? `将中止任务「${job.task_name || job.id}」中尚未完成的条目。`
                                      : `Pending items in "${job.task_name || job.id}" will be cancelled.`
                                  }
                                  confirmLabel={isZh ? '确认取消' : 'Cancel Job'}
                                  cancelLabel={t('common.cancel')}
                                  loading={cancellingId === job.id}
                                  disabled={Boolean(cancellingId)}
                                  onConfirm={() => void handleCancelJob(job)}
                                  trigger={
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      aria-label={isZh ? `取消任务 ${job.task_name || job.id}` : `Cancel job ${job.task_name || job.id}`}
                                      title={isZh ? '取消任务' : 'Cancel job'}
                                    >
                                      <XCircle size={13} />
                                    </button>
                                  }
                                />
                              )
                            )}
                            {activeKey && (
                              deletingId === job.id ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ color: 'var(--danger)' }}
                                  disabled
                                  aria-label={isZh ? '删除中' : 'Deleting'}
                                >
                                  <Trash2 size={13} />
                                </button>
                              ) : (
                                <UiPopconfirm
                                  tone="danger"
                                  title={isZh ? '删除此任务记录？' : 'Delete this job record?'}
                                  description={
                                    isZh
                                      ? `删除后将无法再下载「${job.task_name || job.id}」的生成结果。`
                                      : `Output files for "${job.task_name || job.id}" will no longer be downloadable.`
                                  }
                                  confirmLabel={isZh ? '确认删除' : 'Delete'}
                                  cancelLabel={t('common.cancel')}
                                  loading={deletingId === job.id}
                                  disabled={Boolean(deletingId)}
                                  onConfirm={() => void handleDeleteJob(job)}
                                  trigger={
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      style={{ color: 'var(--danger)' }}
                                      aria-label={isZh ? `删除任务记录 ${job.task_name || job.id}` : `Delete job ${job.task_name || job.id}`}
                                      title={isZh ? '删除记录' : 'Delete record'}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  }
                                />
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create Batch Job Right Drawer */}
      <UiDrawer
        side="right"
        open={createOpen}
        onOpenChange={(next) => {
          if (!next && submitting) return
          setCreateOpen(next)
        }}
        preventClose={submitting}
        title={t('batchImage.actions.createJob')}
        description={
          isZh
            ? '每行输入 1 条提示词，后台异步并发生成并支持打包下载 ZIP。'
            : 'Enter one prompt per line to queue an asynchronous batch generation job.'
        }
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setCreateOpen(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="batch-image-create-form"
              className="btn btn-primary"
              disabled={submitting || !model || promptLines.length === 0}
            >
              {submitting ? t('common.saving') : isZh ? '提交任务' : 'Submit Job'}
            </button>
          </div>
        }
      >
        <form id="batch-image-create-form" onSubmit={(e) => void handleCreate(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '任务名称' : 'Task Name'}</label>
            <input
              type="text"
              className="input"
              placeholder={isZh ? '选填，方便检索' : 'Optional label'}
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
            />
          </div>
          <div className="b3-field">
            <label>{isZh ? '模型' : 'Model'}</label>
            <PearlSelect
              value={model}
              ariaLabel={isZh ? '模型' : 'Model'}
              style={{ width: '100%' }}
              options={models.map((m) => ({ value: m.id, label: m.id }))}
              onChange={(val) => setModel(val)}
            />
          </div>
          <div className="b3-grid-2">
            <div className="b3-field">
              <label>{isZh ? '画幅' : 'Aspect'}</label>
              <PearlSelect
                value={aspectRatio}
                ariaLabel={isZh ? '画幅' : 'Aspect'}
                style={{ width: '100%' }}
                options={[
                  { value: '1:1', label: '1:1' },
                  { value: '16:9', label: '16:9' },
                  { value: '9:16', label: '9:16' },
                  { value: '4:3', label: '4:3' },
                ]}
                onChange={(val) => setAspectRatio(val)}
              />
            </div>
            <div className="b3-field">
              <label>{isZh ? '分辨率' : 'Size'}</label>
              <PearlSelect
                value={imageSize}
                ariaLabel={isZh ? '分辨率' : 'Size'}
                style={{ width: '100%' }}
                options={[
                  { value: '1K', label: '1K' },
                  { value: '2K', label: '2K' },
                  { value: '4K', label: '4K' },
                ]}
                onChange={(val) => setImageSize(val)}
              />
            </div>
          </div>
          <div className="b3-field">
            <div className="b3-between">
              <label>{isZh ? '提示词列表（每行 1 条）*' : 'Prompts (one per line) *'}</label>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                {isZh ? `${promptLines.length} 条提示词` : `${promptLines.length} prompts`}
              </span>
            </div>
            <textarea
              rows={8}
              required
              className="input"
              placeholder={isZh ? '每行输入一条生图提示词…' : 'Enter one image prompt per line…'}
              value={promptsText}
              onChange={(e) => setPromptsText(e.target.value)}
            />
          </div>
        </form>
      </UiDrawer>

      {/* Job Detail Right Drawer */}
      <UiDrawer
        side="right"
        open={Boolean(detailJob)}
        onOpenChange={(o) => !o && setDetailJob(null)}
        title={detailJob?.task_name || detailJob?.id || ''}
        description={detailJob ? detailJob.model : undefined}
        footer={
          <div className="b3-between" style={{ width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={detailItemsQuery.isFetching}
              onClick={() => void detailItemsQuery.refetch()}
            >
              <RefreshCw size={14} className={detailItemsQuery.isFetching ? 'animate-spin' : undefined} />
              <span>{t('common.refresh')}</span>
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setDetailJob(null)}>
              {isZh ? '关闭' : 'Close'}
            </button>
          </div>
        }
      >
        {detailJob && (() => {
          const st = jobStatusMeta(detailJob.status, isZh)
          const items = detailItemsQuery.data?.data ?? []
          return (
            <div className="b3-stack">
              <div className="b3-soft-box b3-stack" style={{ gap: 10 }}>
                <div className="b3-between">
                  <UiBadge variant="dot" tone={st.tone}>
                    {st.label}
                  </UiBadge>
                  <span className="font-mono" style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                    {detailJob.success_count} / {detailJob.fail_count} / {detailJob.item_count} · $
                    {(detailJob.actual_cost ?? detailJob.estimated_cost ?? 0).toFixed(4)}
                  </span>
                </div>
                {detailJob.status === 'completed' && !detailJob.output_deleted_at && activeKey && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={downloadingId === detailJob.id}
                    onClick={() => void handleDownloadZip(detailJob)}
                  >
                    <Download size={14} />
                    <span>
                      {downloadingId === detailJob.id
                        ? isZh
                          ? '正在打包下载…'
                          : 'Downloading…'
                        : isZh
                          ? '打包下载全部图片 (ZIP)'
                          : 'Download All Images (ZIP)'}
                    </span>
                  </button>
                )}
              </div>

              {detailItemsQuery.isLoading ? (
                <div className="b3-stack">
                  <UiSkeleton variant="block" height={64} />
                  <UiSkeleton variant="block" height={64} />
                  <UiSkeleton variant="block" height={64} />
                </div>
              ) : detailItemsQuery.isError ? (
                <div className="pearl-callout pearl-callout--danger b3-between" role="alert">
                  <div className="b3-row" style={{ gap: 6 }}>
                    <AlertCircle size={15} />
                    <span style={{ fontSize: 'var(--fs-sm)' }}>
                      {isZh ? '条目明细加载失败' : 'Failed to load job items'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void detailItemsQuery.refetch()}
                  >
                    {t('common.tryAgain')}
                  </button>
                </div>
              ) : items.length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--muted)', padding: '24px 0', fontSize: 'var(--fs-sm)' }}>
                  {isZh ? '暂无子任务条目' : 'No items found for this job'}
                </p>
              ) : (
                items.map((item) => {
                  const itemSt = jobStatusMeta(item.status, isZh)
                  return (
                    <div key={item.custom_id} className="b3-between b3-soft-box" style={{ fontSize: 'var(--fs-sm)' }}>
                      <div style={{ minWidth: 0 }}>
                        <div className="b3-row" style={{ gap: 8 }}>
                          <strong className="font-mono">{item.custom_id}</strong>
                          <UiBadge variant="dot" tone={itemSt.tone}>
                            {itemSt.label}
                          </UiBadge>
                        </div>
                        {item.prompt_preview && (
                          <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>{item.prompt_preview}</p>
                        )}
                        {item.error && (
                          <p style={{ margin: '4px 0 0', color: 'var(--danger)' }}>{item.error.message}</p>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )
        })()}
      </UiDrawer>
    </PearlAccountPage>
  )
}

export function BatchImagePage() {
  return (
    <PearlWorkspaceShell>
      <BatchImageContent />
    </PearlWorkspaceShell>
  )
}
