/**
 * /docs and /docs/:slug — batch 1. Vue counterpart: ui/public/PublicDocs.vue.
 * Content is the verbatim-ported pure-TS builder (features/docs/content/);
 * tab grouping/labels mirror Vue DOC_TABS. Default page: quick-start;
 * legacy /docs?page=<slug> upgrades to /docs/<slug> (same as Vue).
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { docsDomain, docSearchText, type DocPage, type DocSection } from '@/api/domains/docs'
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
  const [copied, setCopied] = useState(false)
  return (
    <div style={{ margin: '12px 0' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 12,
          color: 'var(--muted)',
          marginBottom: 6,
        }}
      >
        <span>{label}</span>
        <button
          type="button"
          className="chip"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            })
          }}
        >
          {copied ? '✓' : 'Copy'}
        </button>
      </div>
      <div className="markdown">
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    </div>
  )
}

function Section({ section, clientMode }: { section: DocSection; clientMode: 'desktop' | 'cli' }) {
  return (
    <section id={section.id} style={{ marginTop: 30 }}>
      <h2 style={{ fontSize: 20, margin: '0 0 10px' }}>{section.title}</h2>
      {section.text.map((paragraph, i) => (
        <p key={i} style={{ lineHeight: 1.78, margin: '0 0 12px' }}>
          {paragraph}
        </p>
      ))}
      {section.byClient ? (
        <p style={{ lineHeight: 1.78, margin: '0 0 12px' }}>{section.byClient[clientMode]}</p>
      ) : null}
      {section.steps?.length ? (
        <ol style={{ lineHeight: 1.78, paddingLeft: 22 }}>
          {section.steps.map((step, i) => (
            <li key={i} style={{ marginBottom: 6 }}>
              {step}
            </li>
          ))}
        </ol>
      ) : null}
      {section.table ? (
        <div className="table-wrap" style={{ margin: '12px 0' }}>
          <table className="data">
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
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '12px 0' }}>
          {section.downloads.map((d) => (
            <a key={d.href} className="btn btn-sm" href={d.href} download={d.filename}>
              {d.label}
              {d.meta ? <span style={{ color: 'var(--muted)' }}>{d.meta}</span> : null}
            </a>
          ))}
        </div>
      ) : null}
      {section.links?.length ? (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '12px 0' }}>
          {section.links.map((l) =>
            l.to.startsWith('/docs') ? (
              <Link key={l.to + l.label} className="btn btn-sm" to={l.to}>
                {l.label}
              </Link>
            ) : (
              // Cross-boundary (still Vue) route: full-page navigation.
              <a key={l.to + l.label} className="btn btn-sm" href={l.to}>
                {l.label}
              </a>
            ),
          )}
        </div>
      ) : null}
      {section.resources?.length ? (
        <ul style={{ lineHeight: 1.9, paddingLeft: 20 }}>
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

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr)',
        gap: 26,
        alignItems: 'start',
      }}
      className="docs-layout"
    >
      <aside className="glass" style={{ padding: 18, position: 'sticky', top: 84 }}>
        <button
          type="button"
          className="btn btn-sm docs-menu-button"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          style={{ marginBottom: 12 }}
        >
          {menuOpen ? (isZh ? '收起文档目录' : 'Hide menu') : isZh ? '文档目录' : 'Contents'}
        </button>
        <div className={menuOpen ? 'docs-directory open' : 'docs-directory'}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '搜索文档' : 'Search docs'}
            aria-label={isZh ? '搜索文档' : 'Search docs'}
            style={{
              width: '100%',
              border: '1px solid var(--glass-edge)',
              borderRadius: 999,
              padding: '8px 14px',
              background: 'transparent',
              marginBottom: 14,
            }}
          />
          <nav aria-label={isZh ? '文档目录' : 'Documentation'}>
            {groups.map((group) => (
              <div key={group.key} style={{ marginBottom: 16 }}>
                <div
                  style={{
                    fontSize: 12,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--muted)',
                    fontWeight: 700,
                    marginBottom: 6,
                  }}
                >
                  {isZh ? group.zh : group.en}
                </div>
                {group.pages.map((p) => (
                  <Link
                    key={p.id}
                    to={`/docs/${p.id}`}
                    aria-current={requested === p.id ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: 'block',
                      padding: '6px 10px',
                      borderRadius: 10,
                      color: requested === p.id ? 'var(--text)' : 'var(--muted)',
                      background: requested === p.id ? 'var(--accent-soft)' : 'transparent',
                      fontWeight: requested === p.id ? 650 : 400,
                      fontSize: 14,
                    }}
                  >
                    {p.title}
                  </Link>
                ))}
              </div>
            ))}
            {groups.length === 0 ? (
              <p style={{ color: 'var(--muted)', fontSize: 14 }}>
                {isZh ? '试试工具名或协议名。' : 'Try a tool or protocol name.'}{' '}
                <button type="button" className="chip" onClick={() => setQuery('')}>
                  {isZh ? '清除搜索' : 'Clear'}
                </button>
              </p>
            ) : null}
          </nav>
        </div>
      </aside>

      <article className="glass" style={{ padding: 'clamp(22px, 4vw, 40px)', minWidth: 0 }}>
        {page ? (
          <>
            <div className="page-kicker">
              {isZh ? '开发文档' : 'Docs'} · {page.category}
            </div>
            <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', margin: '8px 0 10px' }}>{page.title}</h1>
            <p style={{ color: 'var(--muted)', lineHeight: 1.7, margin: 0 }}>{page.description}</p>
            {!isZh ? (
              <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 12 }}>
                Note: Detailed guide content is currently maintained in Chinese; endpoint URLs and
                code examples above work universally.
              </p>
            ) : null}
            {page.sections.some((s) => s.byClient) ? (
              <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={clientMode === 'desktop'}
                  onClick={() => setClientMode('desktop')}
                >
                  {isZh ? '桌面端' : 'Desktop'}
                </button>
                <button
                  type="button"
                  className="chip"
                  aria-pressed={clientMode === 'cli'}
                  onClick={() => setClientMode('cli')}
                >
                  {isZh ? '命令行 CLI' : 'CLI'}
                </button>
              </div>
            ) : null}
            {page.sections.map((section) => (
              <Section key={section.id} section={section} clientMode={clientMode} />
            ))}
            <footer
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                marginTop: 40,
              }}
            >
              {previous ? (
                <Link className="btn btn-sm" to={`/docs/${previous.id}`}>
                  ← {previous.title}
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link className="btn btn-sm" to={`/docs/${next.id}`}>
                  {next.title} →
                </Link>
              ) : null}
            </footer>
          </>
        ) : (
          <div className="state-view">
            <h2>{isZh ? '文档不存在' : 'Document not found'}</h2>
            <p>{requested}</p>
            <Link className="btn" to="/docs">
              {isZh ? '文档目录' : 'Contents'}
            </Link>
          </div>
        )}
      </article>
      <style>{`
        @media (max-width: 820px) {
          .docs-layout { grid-template-columns: minmax(0, 1fr) !important; }
          .docs-layout aside { position: static !important; }
          .docs-directory { display: none; }
          .docs-directory.open { display: block; }
        }
        @media (min-width: 821px) {
          .docs-menu-button { display: none; }
        }
      `}</style>
    </div>
  )
}
