/**
 * /batch-image (alias /docs/batch-image) — 1:1 mirror of Vue BatchImageGuideView.vue.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Download, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react'
import { UiBadge, UiDialog, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlSelect } from '@/components/PearlSelect'
import { batchImageDomain, saveBlob, type BatchImageJob } from '@/api/domains/batchImage'
import { keysDomain } from '@/api/domains/keys'

function BatchImageContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()

  const [selectedKeyId, setSelectedKeyId] = useState<number>(0)
  const [statusFilter, setStatusFilter] = useState('')
  const [taskNameFilter, setTaskNameFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [detailJob, setDetailJob] = useState<BatchImageJob | null>(null)

  // Create form
  const [taskName, setTaskName] = useState('')
  const [model, setModel] = useState('')
  const [aspectRatio, setAspectRatio] = useState('1:1')
  const [imageSize, setImageSize] = useState('1K')
  const [promptsText, setPromptsText] = useState('')
  const [submitting, setSubmitting] = useState(false)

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

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!activeKey?.key || !model || !promptsText.trim() || submitting) return
    const lines = promptsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!lines.length) return
    setSubmitting(true)
    try {
      await batchImageDomain.submitJob(
        activeKey.key,
        {
          model,
          task_name: taskName.trim() || undefined,
          aspect_ratio: aspectRatio,
          image_size: imageSize,
          items: lines.map((prompt, idx) => ({ custom_id: `item-${idx + 1}`, prompt })),
        },
        `batch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      )
      setCreateOpen(false)
      setTaskName('')
      setPromptsText('')
      await jobsQuery.refetch()
      toast.notify({ title: isZh ? '批量出图任务已提交' : 'Batch job submitted', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Submit failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const jobs = jobsQuery.data?.data ?? []

  const actions = useMemo(
    () => (
      <div className="b3-row">
        <button type="button" className="btn btn-secondary" onClick={() => setGuideOpen(true)}>
          <BookOpen size={15} />
          {t('batchImage.actions.usageGuide')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={jobsQuery.isFetching}
          onClick={() => void jobsQuery.refetch()}
        >
          <RefreshCw size={15} />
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
    [activeKey, jobsQuery, t],
  )

  return (
    <PearlAccountPage title={t('batchImageGuide.title')} actions={actions}>
      <div className="b3-stack">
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
              { value: 'queued', label: 'queued' },
              { value: 'running', label: 'running' },
              { value: 'completed', label: 'completed' },
              { value: 'failed', label: 'failed' },
              { value: 'cancelled', label: 'cancelled' },
            ]}
            onChange={(val) => setStatusFilter(val)}
          />
        </div>

        <div className="pearl-account-surface">
          {jobsQuery.isLoading ? (
            <p style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>{t('common.loading')}</p>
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
                  {jobs.map((job) => (
                    <tr key={job.id}>
                      <td>
                        <button
                          type="button"
                          className="points-text"
                          style={{ marginInline: 0, padding: 0 }}
                          onClick={() => setDetailJob(job)}
                        >
                          {job.task_name || job.id}
                        </button>
                      </td>
                      <td className="font-mono" style={{ fontSize: 'var(--fs-sm)' }}>
                        {job.model}
                      </td>
                      <td>
                        <UiBadge
                          variant="dot"
                          tone={
                            job.status === 'completed'
                              ? 'success'
                              : job.status === 'failed'
                                ? 'danger'
                                : 'accent'
                          }
                        >
                          {job.status}
                        </UiBadge>
                      </td>
                      <td className="font-mono">
                        {job.success_count} / {job.fail_count} / {job.item_count}
                      </td>
                      <td className="font-mono">
                        ${(job.actual_cost ?? job.estimated_cost ?? 0).toFixed(4)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
                          {job.status === 'completed' && !job.output_deleted_at && activeKey && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                void batchImageDomain
                                  .downloadZip(activeKey.key, job.id)
                                  .then((b) => saveBlob(b, `${job.task_name || job.id}.zip`))
                              }
                            >
                              <Download size={13} />
                            </button>
                          )}
                          {(job.status === 'queued' || job.status === 'running') && activeKey && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                void batchImageDomain
                                  .cancelJob(activeKey.key, job.id)
                                  .then(() => jobsQuery.refetch())
                              }
                            >
                              <XCircle size={13} />
                            </button>
                          )}
                          {activeKey && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--danger)' }}
                              onClick={() =>
                                void batchImageDomain
                                  .deleteRecord(activeKey.key, job.id)
                                  .then(() => jobsQuery.refetch())
                              }
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <UiDialog open={createOpen} onOpenChange={setCreateOpen} title={t('batchImage.actions.createJob')}>
        <form onSubmit={(e) => void handleCreate(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '任务名称' : 'Task Name'}</label>
            <input
              type="text"
              className="input"
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
            />
          </div>
          <div className="b3-grid-3">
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
            <label>{isZh ? '提示词列表（每行 1 条）*' : 'Prompts (one per line) *'}</label>
            <textarea
              rows={6}
              required
              className="input"
              value={promptsText}
              onChange={(e) => setPromptsText(e.target.value)}
            />
          </div>
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? t('common.saving') : isZh ? '提交任务' : 'Submit Job'}
            </button>
          </div>
        </form>
      </UiDialog>

      <UiDialog
        open={Boolean(detailJob)}
        onOpenChange={(o) => !o && setDetailJob(null)}
        title={detailJob?.task_name || detailJob?.id || ''}
      >
        <div className="b3-stack">
          {(detailItemsQuery.data?.data ?? []).map((item) => (
            <div key={item.custom_id} className="b3-between b3-soft-box" style={{ fontSize: 'var(--fs-sm)' }}>
              <div>
                <strong className="font-mono">{item.custom_id}</strong> · {item.status}
                {item.prompt_preview && (
                  <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>{item.prompt_preview}</p>
                )}
              </div>
              {item.error && <span style={{ color: 'var(--danger)' }}>{item.error.message}</span>}
            </div>
          ))}
        </div>
      </UiDialog>

      <UiDialog open={guideOpen} onOpenChange={setGuideOpen} title={t('batchImage.actions.usageGuide')}>
        <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)', margin: 0 }}>
          {isZh
            ? '批量生图接口兼容异步任务队列：POST /v1/images/batches 提交提示词数组，轮询 GET /v1/images/batches/:id 获取进度，完成后通过 /download 打包下载 ZIP。'
            : 'Submit prompt arrays to POST /v1/images/batches with your API key, poll GET /v1/images/batches/:id, and download the ZIP via /download once completed.'}
        </p>
      </UiDialog>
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
