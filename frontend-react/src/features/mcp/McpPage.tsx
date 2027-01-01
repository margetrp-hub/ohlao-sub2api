/**
 * /settings/mcp — 1:1 mirror of Vue MCPView.vue.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plug, RefreshCw } from 'lucide-react'
import { UiBadge, UiPopconfirm, UiSegmentedControl, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { mcpDomain, type MCPGrant } from '@/api/domains/mcp'
import { resolveRuntimeOrigin } from '@/config/brand'
import { readStorageString, writeStorageString } from '@/lib/persistence'
import { formatDateTime } from '@/lib/format'

function McpContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()

  const [snippetClient, setSnippetClient] = useState<'claude' | 'cursor' | 'json'>(() => {
    const saved = readStorageString('local', 'ohlao:pref:mcp-client', 'claude')
    return saved === 'cursor' || saved === 'json' ? saved : 'claude'
  })

  useEffect(() => {
    writeStorageString('local', 'ohlao:pref:mcp-client', snippetClient)
  }, [snippetClient])
  const [revokingId, setRevokingId] = useState<number | string>('')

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

  function isActive(grant: MCPGrant): boolean {
    return (
      !grant.revoked_at &&
      !grant.invalidated &&
      new Date(grant.expires_at).getTime() > Date.now()
    )
  }

  function grantStatusMeta(grant: MCPGrant): { label: string; tone: 'success' | 'danger' | 'neutral' } {
    if (grant.revoked_at) return { label: t('mcp.revoked'), tone: 'danger' }
    if (grant.invalidated) return { label: t('mcp.invalidated'), tone: 'danger' }
    if (isActive(grant)) return { label: t('mcp.active'), tone: 'success' }
    return { label: t('mcp.expired'), tone: 'neutral' }
  }

  async function handleRevoke(grant: MCPGrant) {
    if (revokingId) return
    setRevokingId(grant.id)
    try {
      await mcpDomain.revokeGrant(grant.id)
      toast.notify({ title: t('mcp.revokeSuccess'), tone: 'success' })
      await grantsQuery.refetch()
    } catch {
      toast.notify({ title: t('mcp.revokeFailed'), tone: 'danger' })
    } finally {
      setRevokingId('')
    }
  }

  const grants = Array.isArray(grantsQuery.data) ? grantsQuery.data : []

  return (
    <PearlAccountPage title={isZh ? 'MCP 接入' : 'MCP Access'}>
      <div className="pearl-mcp-grid">
        <section className="pearl-account-surface pearl-mcp-connection">
          <div className="b3-row" style={{ alignItems: 'flex-start' }}>
            <div className="pearl-mcp-icon">
              <Plug size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 className="pearl-mcp-title">{t('mcp.connectionTitle')}</h2>
              <p className="pearl-mcp-muted" style={{ marginTop: 4 }}>
                {t('mcp.connectionDescription')}
              </p>
            </div>
          </div>

          {configQuery.isError && (
            <div className="pearl-callout pearl-callout--danger b3-between" role="alert">
              <span style={{ fontSize: 'var(--fs-sm)' }}>
                {isZh ? 'MCP 接入配置加载失败' : 'Failed to load MCP connection config'}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void configQuery.refetch()}
              >
                {t('common.tryAgain')}
              </button>
            </div>
          )}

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
              <span data-testid="copy-endpoint">
                <CopyActionButton
                  text={endpoint}
                  className="btn btn-secondary"
                  label={t('mcp.copyEndpoint')}
                  disabled={!endpoint}
                />
              </span>
            </div>
          </div>

          <ol className="pearl-mcp-muted" style={{ paddingLeft: 18, display: 'grid', gap: 6 }}>
            <li>{t('mcp.connectStep1')}</li>
            <li>{t('mcp.connectStep2')}</li>
            <li>{t('mcp.connectStep3')}</li>
          </ol>

          <div className="pearl-mcp-snippet">
            <div className="b3-between">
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
              <CopyActionButton
                text={snippetContent}
                className="btn btn-ghost btn-sm"
                label={isZh ? '复制配置' : 'Copy snippet'}
                copiedLabel={isZh ? '已复制' : 'Copied'}
                disabled={!endpoint}
              />
            </div>
            <pre className="pearl-mcp-code">
              <code>{snippetContent}</code>
            </pre>
          </div>
          <p className="pearl-mcp-muted">{t('mcp.capabilities')}</p>
        </section>

        <section className="pearl-account-surface pearl-mcp-grants">
          <div className="b3-between">
            <div style={{ minWidth: 0 }}>
              <h2 className="pearl-mcp-title">{t('mcp.grantsTitle')}</h2>
              <p className="pearl-mcp-muted" style={{ marginTop: 4 }}>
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
              <RefreshCw size={14} className={grantsQuery.isFetching ? 'animate-spin' : undefined} />
              {t('common.refresh')}
            </button>
          </div>

          {grantsQuery.isLoading ? (
            <p className="pearl-mcp-muted">{t('mcp.loading')}</p>
          ) : grantsQuery.isError ? (
            <div className="pearl-callout pearl-callout--danger b3-between" role="alert">
              <span style={{ fontSize: 'var(--fs-sm)' }}>
                {isZh ? '授权记录加载失败' : 'Failed to load MCP grants'}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void grantsQuery.refetch()}
              >
                {t('common.tryAgain')}
              </button>
            </div>
          ) : grants.length === 0 ? (
            <p className="pearl-mcp-empty">{t('mcp.empty')}</p>
          ) : (
            <div className="b3-stack">
              {grants.map((grant) => {
                const st = grantStatusMeta(grant)
                return (
                  <div
                    key={grant.id}
                    className="b3-between b3-soft-box"
                    data-grant-id={grant.id}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="b3-row" style={{ gap: 6 }}>
                        <strong>{grant.client_name}</strong>
                        <span className="pearl-mcp-badge">
                          {grant.scope === 'admin' ? t('mcp.adminScope') : t('mcp.userScope')}
                        </span>
                        <span className="pearl-mcp-badge is-accent">
                          {grant.read_only ? t('mcp.readOnly') : t('mcp.readWrite')}
                        </span>
                        <UiBadge variant="dot" tone={st.tone}>
                          {st.label}
                        </UiBadge>
                      </div>
                      <p className="font-mono" style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                        {grant.client_id}
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                        {formatDateTime(grant.created_at)} → {formatDateTime(grant.expires_at)}
                      </p>
                    </div>
                    {!grant.revoked_at && (
                      revokingId === grant.id ? (
                        <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} disabled>
                          {t('common.processing')}
                        </button>
                      ) : (
                        <UiPopconfirm
                          tone="danger"
                          title={t('mcp.revokeTitle')}
                          description={t('mcp.revokeConfirm', { name: grant.client_name })}
                          confirmLabel={t('mcp.revoke')}
                          cancelLabel={t('common.cancel')}
                          loading={revokingId === grant.id}
                          disabled={Boolean(revokingId)}
                          onConfirm={() => void handleRevoke(grant)}
                          trigger={
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--danger)' }}
                              data-testid="confirm-revoke-trigger"
                            >
                              {t('mcp.revoke')}
                            </button>
                          }
                        />
                      )
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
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
