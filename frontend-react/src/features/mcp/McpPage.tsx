/**
 * /settings/mcp — 1:1 mirror of Vue MCPView.vue.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plug, RefreshCw } from 'lucide-react'
import { UiDialog, UiSegmentedControl, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { mcpDomain, type MCPGrant } from '@/api/domains/mcp'
import { resolveRuntimeOrigin } from '@/config/brand'
import { formatDateTime } from '@/lib/format'

function McpContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()

  const [snippetClient, setSnippetClient] = useState<'claude' | 'cursor' | 'json'>('claude')
  const [snippetCopied, setSnippetCopied] = useState(false)
  const [revokeTarget, setRevokeTarget] = useState<MCPGrant | null>(null)
  const [revoking, setRevoking] = useState(false)

  const configQuery = useQuery({
    queryKey: ['mcp-connection-config'],
    queryFn: ({ signal }) => mcpDomain.getConnectionConfig(signal),
  })
  const grantsQuery = useQuery({
    queryKey: ['mcp-grants'],
    queryFn: ({ signal }) => mcpDomain.listGrants(signal),
  })

  const endpoint = configQuery.data?.resource || ''
  const snippetContent = useMemo(() => {
    const url = endpoint || `${resolveRuntimeOrigin()}/mcp`
    if (snippetClient === 'cursor') {
      return JSON.stringify({ mcpServers: { sub2api: { url } } }, null, 2)
    }
    if (snippetClient === 'claude') {
      return JSON.stringify(
        { mcpServers: { sub2api: { command: 'npx', args: ['-y', 'mcp-remote', url] } } },
        null,
        2,
      )
    }
    return JSON.stringify({ endpoint: url, transport: 'streamable-http' }, null, 2)
  }, [endpoint, snippetClient])

  async function copyText(val: string, markSnippet = false) {
    if (!val) return
    try {
      await navigator.clipboard.writeText(val)
      if (markSnippet) {
        setSnippetCopied(true)
        window.setTimeout(() => setSnippetCopied(false), 1800)
      }
      toast.notify({ title: t('common.copied'), tone: 'success' })
    } catch {
      toast.notify({ title: t('common.copyFailed'), tone: 'danger' })
    }
  }

  function isActive(grant: MCPGrant): boolean {
    return (
      !grant.revoked_at &&
      !grant.invalidated &&
      new Date(grant.expires_at).getTime() > Date.now()
    )
  }

  async function handleRevoke() {
    if (!revokeTarget || revoking) return
    setRevoking(true)
    try {
      await mcpDomain.revokeGrant(revokeTarget.id)
      setRevokeTarget(null)
      toast.notify({ title: t('mcp.revokeSuccess'), tone: 'success' })
      await grantsQuery.refetch()
    } catch {
      toast.notify({ title: t('mcp.revokeFailed'), tone: 'danger' })
    } finally {
      setRevoking(false)
    }
  }

  const grants = Array.isArray(grantsQuery.data) ? grantsQuery.data : []

  return (
    <PearlAccountPage title={isZh ? 'MCP 接入' : 'MCP Access'}>
      <div className="pearl-mcp-grid">
        <section className="pearl-account-surface pearl-mcp-connection b3-pad b3-stack">
          <div className="b3-row" style={{ alignItems: 'flex-start' }}>
            <div className="pearl-mcp-icon" style={{ padding: 10, borderRadius: 12 }}>
              <Plug size={20} />
            </div>
            <div>
              <h2 className="pearl-mcp-title" style={{ margin: 0, fontSize: 'var(--fs-subtitle)' }}>
                {t('mcp.connectionTitle')}
              </h2>
              <p className="pearl-mcp-muted" style={{ margin: '4px 0 0', fontSize: 'var(--fs-body)' }}>
                {t('mcp.connectionDescription')}
              </p>
            </div>
          </div>

          <div className="b3-field">
            <label htmlFor="mcp-endpoint">{t('mcp.endpoint')}</label>
            <div className="b3-row">
              <input
                id="mcp-endpoint"
                className="input font-mono"
                style={{ flex: 1 }}
                value={endpoint}
                readOnly
                placeholder={configQuery.isLoading ? t('mcp.connectionLoading') : ''}
              />
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="copy-endpoint"
                disabled={!endpoint}
                onClick={() => void copyText(endpoint)}
              >
                {t('mcp.copyEndpoint')}
              </button>
            </div>
          </div>

          <ol className="pearl-mcp-muted" style={{ paddingLeft: 18, margin: 0, fontSize: 'var(--fs-body)', display: 'grid', gap: 6 }}>
            <li>{t('mcp.connectStep1')}</li>
            <li>{t('mcp.connectStep2')}</li>
            <li>{t('mcp.connectStep3')}</li>
          </ol>

          <div className="pearl-mcp-snippet">
            <div className="b3-between" style={{ marginBottom: 10 }}>
              <UiSegmentedControl
                size="sm"
                value={snippetClient}
                label={isZh ? '客户端配置格式' : 'Client format'}
                options={[
                  { value: 'claude', label: 'Claude Desktop' },
                  { value: 'cursor', label: 'Cursor' },
                  { value: 'json', label: isZh ? '通用 JSON' : 'Generic JSON' },
                ]}
                onValueChange={(v) => setSnippetClient(String(v) as 'claude' | 'cursor' | 'json')}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!endpoint}
                onClick={() => void copyText(snippetContent, true)}
              >
                {snippetCopied
                  ? isZh
                    ? '已复制'
                    : 'Copied'
                  : isZh
                    ? '复制配置'
                    : 'Copy snippet'}
              </button>
            </div>
            <pre className="pearl-mcp-code">
              <code>{snippetContent}</code>
            </pre>
          </div>
          <p className="pearl-mcp-muted" style={{ margin: 0, fontSize: 'var(--fs-body)' }}>
            {t('mcp.capabilities')}
          </p>
        </section>

        <section className="pearl-account-surface pearl-mcp-grants b3-pad b3-stack">
          <div className="b3-between">
            <div>
              <h2 className="pearl-mcp-title" style={{ margin: 0, fontSize: 'var(--fs-subtitle)' }}>
                {t('mcp.grantsTitle')}
              </h2>
              <p className="pearl-mcp-muted" style={{ margin: '4px 0 0', fontSize: 'var(--fs-body)' }}>
                {t('mcp.grantsDescription')}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid="refresh-grants"
              disabled={grantsQuery.isFetching}
              onClick={() => void grantsQuery.refetch()}
            >
              <RefreshCw size={14} />
              {t('common.refresh')}
            </button>
          </div>

          {grantsQuery.isLoading ? (
            <p style={{ color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>{t('mcp.loading')}</p>
          ) : grants.length === 0 ? (
            <p className="pearl-mcp-empty" style={{ textAlign: 'center', padding: 28, fontSize: 'var(--fs-body)' }}>
              {t('mcp.empty')}
            </p>
          ) : (
            <div className="b3-stack">
              {grants.map((grant) => (
                <div
                  key={grant.id}
                  className="b3-between b3-soft-box"
                  data-grant-id={grant.id}
                >
                  <div>
                    <div className="b3-row" style={{ gap: 6 }}>
                      <strong>{grant.client_name}</strong>
                      <span className="pearl-mcp-badge">
                        {grant.scope === 'admin' ? t('mcp.adminScope') : t('mcp.userScope')}
                      </span>
                      <span className="pearl-mcp-badge is-accent">
                        {grant.read_only ? t('mcp.readOnly') : t('mcp.readWrite')}
                      </span>
                      <span style={{ fontSize: 'var(--fs-sm)', color: isActive(grant) ? 'var(--success)' : 'var(--muted)' }}>
                        {grant.revoked_at
                          ? t('mcp.revoked')
                          : grant.invalidated
                            ? t('mcp.invalidated')
                            : isActive(grant)
                              ? t('mcp.active')
                              : t('mcp.expired')}
                      </span>
                    </div>
                    <p className="font-mono" style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {grant.client_id}
                    </p>
                    <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                      {formatDateTime(grant.created_at)} → {formatDateTime(grant.expires_at)}
                    </p>
                  </div>
                  {!grant.revoked_at && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => setRevokeTarget(grant)}
                    >
                      {t('mcp.revoke')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <UiDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title={t('mcp.revokeTitle')}
      >
        <p style={{ fontSize: 'var(--fs-body)' }}>
          {t('mcp.revokeConfirm', { name: revokeTarget?.client_name || '' })}
        </p>
        <div className="b3-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-secondary" onClick={() => setRevokeTarget(null)}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            data-testid="confirm-revoke"
            disabled={revoking}
            onClick={() => void handleRevoke()}
          >
            {revoking ? t('common.processing') : t('mcp.revoke')}
          </button>
        </div>
      </UiDialog>
    </PearlAccountPage>
  )
}

export function McpPage() {
  return (
    <PearlWorkspaceShell>
      <McpContent />
    </PearlWorkspaceShell>
  )
}
