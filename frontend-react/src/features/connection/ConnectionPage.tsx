/**
 * /keys/connect — 1:1 mirror of Vue ConnectionView.vue.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Clipboard, Plus, Sparkles } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell, useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { PearlSelect } from '@/components/PearlSelect'
import { useLocale } from '@/app/useLocale'
import { catalogDomain } from '@/api/domains/catalog'
import { channelsDomain } from '@/api/domains/channels'
import {
  connectionBase,
  connectionDomain,
  connectionFiles,
  oneClickTerminalCommands,
  usableKey,
  type CatalogResult,
  type ConnectionClient,
  type ConnectionSmokeResult,
} from '@/api/domains/connection'
import { keysDomain } from '@/api/domains/keys'
import { resolveRuntimeOrigin } from '@/config/brand'
import { usageDomain } from '@/api/domains/usage'
import type { UsageLog } from '@/api/contracts/usage'
import { aggregateModelCards, isTokenModel } from '@/features/model-plaza/modelCards'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/lib/format'

function ConnectionContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl)

  const headerActions = useMemo(
    () => (
      <div className="connection-header-actions">
        <PlaneLink to="/model-plaza" className="connection-link">
          <ArrowLeft size={14} />
          {t('connection.back')}
        </PlaneLink>
        <PlaneLink to="/dashboard" className="connection-link">
          {t('connection.finish')}
          <ArrowRight size={14} />
        </PlaneLink>
      </div>
    ),
    [t],
  )
  useWorkspaceHeader(t('connection.title'), headerActions)

  const plazaQuery = useQuery({
    queryKey: ['connection-plaza'],
    queryFn: ({ signal }) => catalogDomain.getModelPlaza({ signal }),
  })
  const groupsQuery = useQuery({
    queryKey: ['user-available-groups'],
    queryFn: ({ signal }) => channelsDomain.getAvailableGroups(signal),
  })

  const cards = useMemo(() => aggregateModelCards(plazaQuery.data?.groups ?? []), [plazaQuery.data])
  const [modelName, setModelName] = useState('')
  const [groupId, setGroupId] = useState(0)
  const [keyId, setKeyId] = useState(0)
  const [client, setClient] = useState<ConnectionClient>('api')
  const [newKeyName, setNewKeyName] = useState('')
  const [creating, setCreating] = useState(false)
  const [copiedFile, setCopiedFile] = useState(-1)
  const [copiedCmd, setCopiedCmd] = useState<'' | 'powershell' | 'bash'>('')
  const [copiedAgent, setCopiedAgent] = useState(false)

  const [checking, setChecking] = useState(false)
  const [catalog, setCatalog] = useState<CatalogResult | null>(null)
  const [checkError, setCheckError] = useState('')

  const [smokeLoading, setSmokeLoading] = useState(false)
  const [smokeResult, setSmokeResult] = useState<ConnectionSmokeResult | null>(null)
  const [smokeError, setSmokeError] = useState('')

  const [usageLoading, setUsageLoading] = useState(false)
  const [usageChecked, setUsageChecked] = useState(false)
  const [usageRecord, setUsageRecord] = useState<UsageLog | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const selectedCard = useMemo(() => cards.find((c) => c.name === modelName), [cards, modelName])
  const groupOffers = useMemo(() => {
    const map = new Map<number, NonNullable<typeof selectedCard>['offers'][number]>()
    for (const item of selectedCard?.offers ?? []) {
      if (!map.has(item.group.id)) map.set(item.group.id, item)
    }
    return [...map.values()]
  }, [selectedCard])

  const offer = useMemo(
    () => groupOffers.find((item) => item.group.id === groupId),
    [groupId, groupOffers],
  )
  const availableGroup = useMemo(
    () => (groupsQuery.data ?? []).find((g) => g.id === groupId),
    [groupId, groupsQuery.data],
  )
  const canCreate = Boolean(availableGroup && offer)

  // Initialize from query params or defaults once cards load
  useEffect(() => {
    if (!cards.length) return
    const reqModel = searchParams.get('model') || ''
    const reqGroup = Number(searchParams.get('group') || 0)
    if (reqModel && cards.some((c) => c.name === reqModel)) {
      setModelName(reqModel)
    } else if (!modelName) {
      if (reqGroup) {
        const matchCard = cards.find((c) => c.offers.some((o) => o.group.id === reqGroup))
        setModelName(matchCard ? matchCard.name : cards[0].name)
      } else {
        setModelName(cards[0].name)
      }
    }
    if (reqGroup) setGroupId(reqGroup)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards])

  useEffect(() => {
    if (groupOffers.length > 0 && !groupOffers.some((o) => o.group.id === groupId)) {
      setGroupId(groupOffers[0].group.id)
    }
  }, [groupId, groupOffers])

  const keysQuery = useQuery({
    queryKey: ['connection-keys', groupId],
    enabled: groupId > 0,
    queryFn: ({ signal }) => keysDomain.list(1, 50, { group_id: groupId, status: 'active' }, signal),
  })

  const eligibleKeys = useMemo(
    () => (keysQuery.data?.items ?? []).filter((k) => usableKey(k, groupId)),
    [groupId, keysQuery.data?.items],
  )
  const selectedKey = useMemo(
    () => eligibleKeys.find((k) => k.id === keyId),
    [eligibleKeys, keyId],
  )

  const base = useMemo(() => {
    try {
      return connectionBase(apiBaseUrl, resolveRuntimeOrigin())
    } catch {
      return ''
    }
  }, [apiBaseUrl])

  const clients = useMemo<ConnectionClient[]>(() => {
    if (!offer || !isTokenModel(offer.model)) return ['api']
    const platform = offer.group.platform === 'composite' ? offer.model.platform : offer.group.platform
    if (platform === 'openai') {
      return availableGroup?.allow_messages_dispatch ? ['codex', 'claude', 'api'] : ['codex', 'api']
    }
    return platform === 'anthropic' ? ['claude', 'api'] : ['api']
  }, [availableGroup?.allow_messages_dispatch, offer])

  useEffect(() => {
    if (!clients.includes(client)) setClient(clients[0])
  }, [client, clients])

  useEffect(() => {
    setCatalog(null)
    setCheckError('')
    setSmokeResult(null)
    setSmokeError('')
    setUsageChecked(false)
    setUsageRecord(null)
  }, [modelName, groupId, keyId, base])

  const previewFiles = useMemo(
    () => connectionFiles(client, base, modelName, 'YOUR_API_KEY'),
    [base, client, modelName],
  )

  async function handleCreateKey(e: FormEvent) {
    e.preventDefault()
    if (!newKeyName.trim() || !groupId || creating) return
    setCreating(true)
    try {
      const created = await keysDomain.create({ name: newKeyName.trim(), group_id: groupId })
      setNewKeyName('')
      await queryClient.invalidateQueries({ queryKey: ['connection-keys', groupId] })
      setKeyId(created.id)
      toast.notify({ title: t('keys.keyCreatedSuccess'), tone: 'success' })
    } catch {
      toast.notify({ title: t('connection.createFailed'), tone: 'danger' })
    } finally {
      setCreating(false)
    }
  }

  async function copyFile(index: number) {
    const files = connectionFiles(client, base, modelName, selectedKey?.key || 'YOUR_API_KEY')
    const target = files[index]
    if (!target) return
    await navigator.clipboard.writeText(target.content)
    setCopiedFile(index)
    window.setTimeout(() => setCopiedFile(-1), 1800)
  }

  async function copyTerminal(kind: 'powershell' | 'bash') {
    if (!selectedKey) return
    const cmds = oneClickTerminalCommands(client, base, modelName, selectedKey.key)
    await navigator.clipboard.writeText(cmds[kind])
    setCopiedCmd(kind)
    window.setTimeout(() => setCopiedCmd(''), 1800)
  }

  async function copyAgentPrompt() {
    const origin = typeof window !== 'undefined' ? window.location.origin : base
    const prompt = isZh
      ? `请帮我接入 API 网关（${base}/v1），模型 ${modelName || 'gpt-5.4'}，先读取 ${origin}/agent-setup/guide.md 并按步骤完成配置。`
      : `Configure my client for ${base}/v1 using model ${modelName || 'gpt-5.4'}. Read ${origin}/agent-setup/guide.md first.`
    await navigator.clipboard.writeText(prompt)
    setCopiedAgent(true)
    window.setTimeout(() => setCopiedAgent(false), 1800)
  }

  async function handleCheckCatalog() {
    if (!selectedKey || !base || checking) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setChecking(true)
    setCheckError('')
    try {
      setCatalog(await connectionDomain.checkModelCatalog(base, selectedKey.key, modelName, ctrl.signal))
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setChecking(false)
    }
  }

  async function handleSmokeTest() {
    if (!selectedKey || !base || !modelName || smokeLoading) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setSmokeLoading(true)
    setSmokeError('')
    try {
      const platform = availableGroup?.platform || offer?.group.platform
      setSmokeResult(
        await connectionDomain.runSmokeTest(base, selectedKey.key, modelName, platform, ctrl.signal),
      )
    } catch (err) {
      setSmokeError(err instanceof Error ? err.message : 'Smoke test failed')
    } finally {
      setSmokeLoading(false)
    }
  }

  async function handleReadUsage() {
    if (!selectedKey || usageLoading) return
    setUsageLoading(true)
    try {
      const res = await usageDomain.query({
        page: 1,
        page_size: 1,
        api_key_id: selectedKey.id,
        sort_by: 'created_at',
        sort_order: 'desc',
      })
      setUsageRecord(res.items[0] ?? null)
      setUsageChecked(true)
    } finally {
      setUsageLoading(false)
    }
  }

  if (plazaQuery.isLoading || groupsQuery.isLoading) {
    return (
      <div className="connection-studio" data-composition="pearl">
        <p style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }} role="status">
          {t('connection.loading')}
        </p>
      </div>
    )
  }

  return (
    <div className="connection-studio" data-composition="pearl">
      <div className="connection-layout">
        <aside className="connection-route" aria-label={t('connection.routeLabel')}>
          <div
            className="connection-probe"
            data-state={
              checking ? 'pending' : checkError ? 'error' : catalog ? (catalog.listed ? 'success' : 'warning') : 'idle'
            }
            role="status"
          >
            <span aria-hidden="true" />
            {checking
              ? t('connection.checking')
              : checkError ||
                (catalog
                  ? t(catalog.listed ? 'connection.listed' : 'connection.unlisted')
                  : t('connection.unchecked'))}
          </div>
          <p className="connection-eyebrow">{t('connection.meter')}</p>
          <ol>
            <li data-current={!offer}>
              <span>01</span>
              <div>
                <strong>{t('connection.select')}</strong>
                <p>{modelName || t('connection.waiting')}</p>
              </div>
            </li>
            <li data-current={Boolean(offer && !selectedKey)}>
              <span>02</span>
              <div>
                <strong>{t('connection.credential')}</strong>
                <p>{selectedKey?.name || t('connection.waiting')}</p>
              </div>
            </li>
            <li data-current={Boolean(selectedKey)}>
              <span>03</span>
              <div>
                <strong>{t('connection.configure')}</strong>
                <p>
                  {catalog
                    ? t(catalog.listed ? 'connection.listed' : 'connection.unlisted')
                    : t('connection.unchecked')}
                </p>
              </div>
            </li>
          </ol>
          <div className="connection-route-address">
            <span>{t('connection.endpoint')}</span>
            <code>{base || '—'}</code>
          </div>
          <PlaneLink to="/keys" className="connection-link">
            {t('connection.keys')}
            <ArrowRight size={14} />
          </PlaneLink>
        </aside>

        <div className={`connection-work${offer ? ' connection-has-offer' : ''}`}>
          <section className="connection-section connection-select">
            <h2>
              <span>01</span>
              {t('connection.select')}
            </h2>
            <div className="connection-fields">
              <label>
                {t('connection.model')}
                <PearlSelect
                  value={modelName}
                  placeholder={t('connection.chooseModel')}
                  ariaLabel={t('connection.model')}
                  disabled={creating}
                  style={{ width: '100%' }}
                  options={cards.map((card) => ({ value: card.name, label: card.name }))}
                  onChange={(val) => setModelName(val)}
                />
              </label>
              <label>
                {t('connection.group')}
                <PearlSelect
                  value={groupId ? String(groupId) : ''}
                  placeholder={t('connection.chooseGroup')}
                  ariaLabel={t('connection.group')}
                  disabled={!selectedCard || creating}
                  style={{ width: '100%' }}
                  options={groupOffers.map((item) => ({
                    value: String(item.group.id),
                    label: item.group.name,
                    badge: `${item.rate}×`,
                  }))}
                  onChange={(val) => {
                    setGroupId(Number(val))
                    setKeyId(0)
                  }}
                />
              </label>
            </div>
            {offer && (
              <div className="connection-offer">
                <div>
                  <strong>{offer.group.name}</strong>
                  <b>{offer.rate}×</b>
                </div>
                <p>{t('connection.groupNote')}</p>
                <PlaneLink to="/model-plaza" className="connection-link">
                  {t('connection.details')}
                  <ArrowRight size={12} />
                </PlaneLink>
              </div>
            )}
          </section>

          {offer && (
            <section className="connection-section connection-credential">
              <h2>
                <span>02</span>
                {t('connection.credential')}
              </h2>
              {!canCreate && (
                <div className="connection-notice">
                  <p>{t('connection.noAccess')}</p>
                  <PlaneLink to="/purchase" className="connection-link">
                    {t('connection.purchase')}
                  </PlaneLink>
                </div>
              )}
              <label className="connection-key-label">
                {t('connection.existing')}
                <PearlSelect
                  value={String(keyId)}
                  ariaLabel={t('connection.existing')}
                  disabled={keysQuery.isLoading || creating}
                  style={{ width: '100%' }}
                  options={[
                    { value: '0', label: t('connection.chooseKey') },
                    ...eligibleKeys.map((k) => ({
                      value: String(k.id),
                      label: k.name,
                      badge: `…${k.key.slice(-4)}`,
                    })),
                  ]}
                  onChange={(val) => setKeyId(Number(val))}
                />
              </label>
              {canCreate && (
                <details className="connection-create">
                  <summary>
                    <span className="connection-create-label">
                      <Plus size={14} />
                      {t('connection.create')}
                    </span>
                  </summary>
                  <form onSubmit={(e) => void handleCreateKey(e)}>
                    <label>
                      {t('connection.name')}
                      <input
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        required
                        maxLength={100}
                        placeholder={t('connection.namePlaceholder')}
                        disabled={creating}
                      />
                    </label>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={creating || !newKeyName.trim()}
                    >
                      {t(creating ? 'connection.creating' : 'connection.createAction')}
                    </button>
                  </form>
                </details>
              )}
            </section>
          )}

          {offer && base && (
            <section className="connection-section connection-config connection-configure">
              <div className="connection-config-head">
                <h2>
                  <span>03</span>
                  {t('connection.configure')}
                </h2>
                <button
                  type="button"
                  className="btn btn-secondary connection-agent-btn"
                  onClick={() => void copyAgentPrompt()}
                >
                  <Sparkles size={13} />
                  <span>
                    {copiedAgent
                      ? isZh
                        ? '已复制 Agent 接入指令'
                        : 'Agent Prompt Copied'
                      : isZh
                        ? '复制 Agent 一键接入指令'
                        : 'Copy Agent Prompt'}
                  </span>
                </button>
              </div>
              {!selectedKey && (
                <div className="connection-preview-banner" role="status">
                  <span>
                    {isZh
                      ? '模板使用 YOUR_API_KEY，选好密钥后可复制和测试。'
                      : 'Preview uses YOUR_API_KEY. Select a key to copy credentials and test.'}
                  </span>
                </div>
              )}
              <fieldset className="connection-methods">
                <legend>{t('connection.client')}</legend>
                <div className="connection-methods-pill">
                  {clients.map((method) => (
                    <label key={method}>
                      <input
                        type="radio"
                        name="connection-client"
                        value={method}
                        checked={client === method}
                        onChange={() => setClient(method)}
                      />
                      {method === 'codex'
                        ? 'Codex'
                        : method === 'claude'
                          ? 'Claude Code'
                          : t('connection.api')}
                    </label>
                  ))}
                </div>
              </fieldset>
              {previewFiles.map((file, idx) => (
                <article key={file.path} className="connection-file">
                  <header>
                    <code>{file.path}</code>
                    <button type="button" onClick={() => void copyFile(idx)}>
                      {t(
                        copiedFile === idx
                          ? 'connection.copied'
                          : selectedKey && file.secret
                            ? 'connection.copySecret'
                            : 'connection.copy',
                      )}
                      <Clipboard size={13} />
                    </button>
                  </header>
                  <pre>
                    <code>{file.content}</code>
                  </pre>
                </article>
              ))}

              {selectedKey && (
                <>
                  <div className="connection-terminal-quick">
                    <div className="connection-terminal-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void copyTerminal('powershell')}
                      >
                        {copiedCmd === 'powershell'
                          ? isZh
                            ? '已复制 PowerShell 命令'
                            : 'Copied PowerShell'
                          : isZh
                            ? '复制 Windows PowerShell 一键配置'
                            : 'Copy PowerShell Setup'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void copyTerminal('bash')}
                      >
                        {copiedCmd === 'bash'
                          ? isZh
                            ? '已复制 Bash 命令'
                            : 'Copied Bash'
                          : isZh
                            ? '复制 macOS / Linux 一键配置'
                            : 'Copy Bash Setup'}
                      </button>
                    </div>
                  </div>
                  <div className="connection-check">
                    <div className="connection-check-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={checking}
                        data-test="check-catalog"
                        onClick={() => void handleCheckCatalog()}
                      >
                        {t(checking ? 'connection.checking' : 'connection.check')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={smokeLoading || !modelName}
                        data-test="run-smoke-test"
                        onClick={() => void handleSmokeTest()}
                      >
                        {smokeLoading
                          ? isZh
                            ? '真实对话测试中...'
                            : 'Testing Chat...'
                          : isZh
                            ? '发送 1 条真实测试对话'
                            : 'Run Live Chat Test'}
                      </button>
                    </div>
                    {(smokeResult || smokeError) && (
                      <div className="connection-result" role="status" data-test="smoke-result">
                        {smokeResult ? (
                          <>
                            <strong>
                              {smokeResult.ok
                                ? isZh
                                  ? `✅ 真实对话测试通过（耗时 ${smokeResult.latencyMs} ms）`
                                  : `✅ Chat OK (${smokeResult.latencyMs} ms)`
                                : isZh
                                  ? `⚠️ 测试未通过（HTTP ${smokeResult.status} · ${smokeResult.latencyMs} ms）`
                                  : `⚠️ Failed (HTTP ${smokeResult.status})`}
                            </strong>
                            <p>{isZh ? smokeResult.hintZh : smokeResult.hintEn}</p>
                            {!smokeResult.ok && smokeResult.detail && <p>{smokeResult.detail}</p>}
                          </>
                        ) : (
                          <p>{smokeError}</p>
                        )}
                      </div>
                    )}
                    {(catalog || checkError) && (
                      <div className="connection-result" role="status">
                        {catalog ? (
                          <strong>
                            {t(catalog.listed ? 'connection.listed' : 'connection.unlisted')} (
                            {catalog.count})
                          </strong>
                        ) : (
                          <p>{checkError}</p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="connection-usage">
                    <h3>{t('connection.usageTitle')}</h3>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={usageLoading}
                      onClick={() => void handleReadUsage()}
                    >
                      {t(usageLoading ? 'connection.readingUsage' : 'connection.readUsage')}
                    </button>
                    {usageChecked && (
                      <div role="status" className="connection-result">
                        {usageRecord ? (
                          <p>
                            {formatDateTime(usageRecord.created_at)} · $
                            {usageRecord.actual_cost.toFixed(6)}
                          </p>
                        ) : (
                          <p>{t('connection.noUsage')}</p>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

export function ConnectionPage() {
  return (
    <PearlWorkspaceShell>
      <ConnectionContent />
    </PearlWorkspaceShell>
  )
}
