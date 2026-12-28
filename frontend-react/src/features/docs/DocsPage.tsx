/**
 * /docs and /docs/:slug — batch 1. Vue counterpart: ui/public/PublicDocs.vue.
 * Content is the verbatim-ported pure-TS builder (features/docs/content/);
 * tab grouping/labels mirror Vue DOC_TABS. Default page: quick-start;
 * legacy /docs?page=<slug> upgrades to /docs/<slug> (same as Vue).
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import {
  UiAlert,
  UiButton,
  UiCopyButton,
  UiInput,
  UiPageHeader,
  UiPanel,
  UiSegmentedControl,
} from '@ai-design-system/react/primitives'
import { docsDomain, docSearchText, type DocPage, type DocSection } from '@/api/domains/docs'
import { EmptyView } from '@/components/StateViews'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'

const DOC_TABS: Array<{ key: string; zh: string; en: string; ids: string[] }> = [
  { key: 'start', zh: '快速上手', en: 'Quickstart', ids: ['introduction', 'quick-start', 'authentication', 'models', 'client-tools'] },
  { key: 'agent', zh: '编程工具', en: 'Agents & CLI', ids: ['agent-setup', 'codex', 'claude-code', 'gemini-cli', 'opencode', 'cursor', 'cline', 'roo-code'] },
  { key: 'clients', zh: '客户端', en: 'Clients', ids: ['ohlao-assistant', 'cherry-studio', 'chatbox', 'mobile-clients'] },
  { key: 'workflow', zh: '工作流与自托管', en: 'Workflows', ids: ['open-webui', 'dify', 'n8n', 'sdk-tools'] },
  { key: 'api', zh: 'API 与多模态', en: 'APIs & Media', ids: ['chat-completions', 'responses', 'messages', 'gemini', 'streaming', 'tools', 'vision', 'structured-output', 'embeddings', 'image-generation', 'video-generation', 'voice'] },
  { key: 'account', zh: '站内与排错', en: 'Account & Debug', ids: ['concepts', 'account', 'api-keys', 'wallet', 'usage-records', 'membership', 'points-guide', 'affiliate-guide', 'errors'] },
]

function CodeBlock({ label, code }: { label: string; code: string }) {
  return (
    <div className="react-code-block">
      <div className="react-code-head">
        <span>{label}</span>
        <UiCopyButton text={code} />
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function Section({ section, clientMode }: { section: DocSection; clientMode: 'desktop' | 'cli' }) {
  return (
    <section id={section.id} className="react-markdown" style={{ marginTop: 'var(--ui-space-6)' }}>
      <h2>{section.title}</h2>
      {section.text.map((paragraph, i) => (
        <p key={i}>{paragraph}</p>
      ))}
      {section.byClient ? <p>{section.byClient[clientMode]}</p> : null}
      {section.steps?.length ? (
        <ol>
          {section.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      ) : null}
      {section.table ? (
        <div className="react-table-wrap" style={{ margin: 'var(--ui-space-3) 0' }}>
          <table className="react-table">
            <thead>
              <tr>
                {section.table.headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {section.code?.map((c, i) => <CodeBlock key={i} label={c.label} code={c.code} />)}
      {section.downloads?.length ? (
        <div className="react-toolbar" style={{ margin: 'var(--ui-space-3) 0' }}>
          {section.downloads.map((d) => (
            <a key={d.href} href={d.href} download={d.filename}>
              <UiButton type="button" variant="outline" size="sm">
                {d.label}
                {d.meta ? ` · ${d.meta}` : ''}
              </UiButton>
            </a>
          ))}
        </div>
      ) : null}
      {section.links?.length ? (
        <div className="react-toolbar" style={{ margin: 'var(--ui-space-3) 0' }}>
          {section.links.map((l) =>
            l.to.startsWith('/docs') ? (
              <Link key={l.to + l.label} to={l.to}>
                <UiButton type="button" variant="outline" size="sm">
                  {l.label}
                </UiButton>
              </Link>
            ) : (
              <a key={l.to + l.label} href={l.to}>
                <UiButton type="button" variant="outline" size="sm">
                  {l.label}
                </UiButton>
              </a>
            ),
          )}
        </div>
      ) : null}
      {section.resources?.length ? (
        <ul>
          {section.resources.map((r) => (
            <li key={r.href}>
              <a href={r.href} target="_blank" rel="noreferrer">
                {r.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

export function DocsPage() {
  const { slug } = useParams()
  const [searchParams] = useSearchParams()
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const fetchPublicSettings = useAppStore((s) => s.fetchPublicSettings)
  const [query, setQuery] = useState('')
  const [clientMode, setClientMode] = useState<'desktop' | 'cli'>('desktop')
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    void fetchPublicSettings()
  }, [fetchPublicSettings])

  const apiBase = apiBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  const catalog = useMemo(
    () => docsDomain.getDocsCatalog(apiBase, isSubsite),
    [apiBase, isSubsite],
  )
  const orderedPages = useMemo(
    () => DOC_TABS.flatMap((g) => g.ids.flatMap((id) => catalog.byId.get(id) ?? [])),
    [catalog],
  )

  const legacySlug = searchParams.get('page')?.trim()
  if (!slug && legacySlug && catalog.byId.has(legacySlug)) {
    return <Navigate to={`/docs/${legacySlug}`} replace />
  }

  const requested = slug?.trim() || 'quick-start'
  const page: DocPage | undefined = catalog.byId.get(requested)
  const index = orderedPages.findIndex((p) => p.id === page?.id)
  const previous = index > 0 ? orderedPages[index - 1] : undefined
  const next = index >= 0 && index < orderedPages.length - 1 ? orderedPages[index + 1] : undefined

  const term = query.trim().toLowerCase()
  const groups = DOC_TABS.map((group) => ({
    ...group,
    pages: group.ids.flatMap((id) => {
      const item = catalog.byId.get(id)
      if (!item) return []
      return !term || docSearchText(item).includes(term) ? [item] : []
    }),
  })).filter((g) => g.pages.length > 0)

  const clientModeOptions = [
    { value: 'desktop', label: isZh ? '桌面端' : 'Desktop' },
    { value: 'cli', label: isZh ? '命令行 CLI' : 'CLI' },
  ]

  return (
    <div className="react-docs-layout">
      <aside className="react-docs-aside">
        <UiPanel>
          <div className="react-stack">
            <UiButton
              type="button"
              variant="outline"
              size="sm"
              className="react-docs-menu-toggle"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? (isZh ? '收起文档目录' : 'Hide menu') : isZh ? '文档目录' : 'Contents'}
            </UiButton>

            <div className={menuOpen ? 'react-docs-directory open' : 'react-docs-directory'}>
              <div style={{ marginBottom: 'var(--ui-space-4)' }}>
                <UiInput
                  type="search"
                  value={query}
                  onValueChange={setQuery}
                  placeholder={isZh ? '搜索文档' : 'Search docs'}
                  aria-label={isZh ? '搜索文档' : 'Search docs'}
                />
              </div>

              <nav aria-label={isZh ? '文档目录' : 'Documentation'}>
                {groups.map((group) => (
                  <div key={group.key} className="react-docs-nav-group">
                    <div className="react-docs-nav-heading">
                      {isZh ? group.zh : group.en}
                    </div>
                    {group.pages.map((p) => (
                      <Link
                        key={p.id}
                        to={`/docs/${p.id}`}
                        className="react-docs-nav-item"
                        aria-current={requested === p.id ? 'page' : undefined}
                        onClick={() => setMenuOpen(false)}
                      >
                        {p.title}
                      </Link>
                    ))}
                  </div>
                ))}

                {groups.length === 0 ? (
                  <EmptyView
                    title={isZh ? '试试工具名或协议名。' : 'Try a tool or protocol name.'}
                    illustration="search"
                  >
                    <UiButton variant="outline" size="sm" onClick={() => setQuery('')}>
                      {isZh ? '清除搜索' : 'Clear'}
                    </UiButton>
                  </EmptyView>
                ) : null}
              </nav>
            </div>
          </div>
        </UiPanel>
      </aside>

      <UiPanel>
        {page ? (
          <article className="react-stack">
            <UiPageHeader
              eyebrow={`${isZh ? '开发文档' : 'Docs'} · ${page.category}`}
              title={page.title}
              description={page.description}
            />

            {!isZh ? (
              <UiAlert
                tone="info"
                compact
                title="Note: Detailed guide content is currently maintained in Chinese; endpoint URLs and code examples above work universally."
              />
            ) : null}

            {page.sections.some((s) => s.byClient) ? (
              <div>
                <UiSegmentedControl
                  size="sm"
                  block="responsive"
                  label={isZh ? '客户端类型' : 'Client mode'}
                  options={clientModeOptions}
                  value={clientMode}
                  onValueChange={(val) => setClientMode(val as 'desktop' | 'cli')}
                />
              </div>
            ) : null}

            <div>
              {page.sections.map((section) => (
                <Section key={section.id} section={section} clientMode={clientMode} />
              ))}
            </div>

            <footer className="react-docs-pager">
              {previous ? (
                <Link to={`/docs/${previous.id}`}>
                  <UiButton variant="outline" size="sm">
                    ← {previous.title}
                  </UiButton>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link to={`/docs/${next.id}`}>
                  <UiButton variant="outline" size="sm">
                    {next.title} →
                  </UiButton>
                </Link>
              ) : null}
            </footer>
          </article>
        ) : (
          <EmptyView
            title={isZh ? '文档不存在' : 'Document not found'}
            description={requested}
            illustration="search"
          >
            <Link to="/docs">
              <UiButton variant="outline">{isZh ? '文档目录' : 'Contents'}</UiButton>
            </Link>
          </EmptyView>
        )}
      </UiPanel>
    </div>
  )
}
