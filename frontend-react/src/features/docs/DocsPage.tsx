/**
 * /docs and /docs/:slug — 1:1 visual & interactive port of Vue
 * frontend/src/ui/public/PublicDocs.vue (PublicSiteLayout + 3-column docs.css).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Cpu,
  Download,
  Info,
  Laptop,
  List,
  Monitor,
  Search,
  ShieldCheck,
  Terminal,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react'
import { PublicSiteLayout } from '@/app/PublicSiteLayout'
import { PlaneLink } from '@/app/PlaneLink'
import { PearlSelect } from '@/components/PearlSelect'
import { PublicCopy } from '@/components/PublicCopy'
import { DocCodeBlock } from '@/components/DocCodeBlock'
import { ModelIcon } from '@/components/ModelIcon'
import { docsDomain, docSearchText, type DocPage } from '@/api/domains/docs'
import { resolveApiBase } from '@/api/domains/siteConfig'
import { resolveBrandName, resolveRuntimeOrigin } from '@/config/brand'
import { useLocale } from '@/app/useLocale'
import { readStorageString, writeStorageString } from '@/lib/persistence'
import { useAppStore } from '@/stores/app'

type DocTabKey = 'start' | 'clients' | 'agent' | 'workflow' | 'api' | 'account'

const DOC_TABS: Array<{ key: DocTabKey; zh: string; en: string; icon: LucideIcon; ids: string[] }> = [
  { key: 'start', zh: '快速上手', en: 'Quickstart', icon: BookOpen, ids: ['introduction', 'quick-start', 'authentication', 'models', 'client-tools'] },
  { key: 'agent', zh: '编程工具', en: 'Agents & CLI', icon: Terminal, ids: ['agent-setup', 'codex', 'claude-code', 'gemini-cli', 'opencode', 'cursor', 'cline', 'roo-code'] },
  { key: 'clients', zh: '客户端', en: 'Clients', icon: Laptop, ids: ['ohlao-assistant', 'cherry-studio', 'chatbox', 'mobile-clients'] },
  { key: 'workflow', zh: '工作流与自托管', en: 'Workflows', icon: Workflow, ids: ['open-webui', 'dify', 'n8n', 'sdk-tools'] },
  { key: 'api', zh: 'API 与多模态', en: 'APIs & Media', icon: Cpu, ids: ['chat-completions', 'responses', 'messages', 'gemini', 'streaming', 'tools', 'vision', 'structured-output', 'embeddings', 'image-generation', 'video-generation', 'voice'] },
  { key: 'account', zh: '站内与排错', en: 'Account & Debug', icon: ShieldCheck, ids: ['concepts', 'account', 'api-keys', 'wallet', 'usage-records', 'membership', 'points-guide', 'affiliate-guide', 'errors'] },
]

const SHORT_TITLES: Record<string, string> = {
  'agent-setup': 'Agent 接入速查',
  codex: 'Codex',
  'claude-code': 'Claude Code',
  'gemini-cli': 'Gemini CLI',
  opencode: 'OpenCode / OpenClaw',
  'ohlao-assistant': 'OHLAO 助手',
  'mobile-clients': '手机聊天 App',
  'sdk-tools': 'SDK 与调试',
  concepts: '常用术语',
  vision: '图片理解',
  embeddings: '向量与知识库',
}

const SHORT_TITLES_EN: Record<string, string> = {
  'agent-setup': 'Agent Quickstart',
  codex: 'Codex',
  'claude-code': 'Claude Code',
  'gemini-cli': 'Gemini CLI',
  opencode: 'OpenCode / OpenClaw',
  'ohlao-assistant': 'OHLAO Assistant',
  'mobile-clients': 'Mobile Chat Apps',
  'sdk-tools': 'SDKs & Debugging',
  concepts: 'Concepts',
  vision: 'Vision',
  embeddings: 'Embeddings & RAG',
}

const DOC_ICONS: Record<string, string> = {
  codex: 'gpt',
  'claude-code': 'claude',
  'gemini-cli': 'gemini',
}

const HIDE_BASE_URL_IDS = new Set([
  'agent-setup',
  'client-tools',
  'mobile-clients',
  'claude-code',
  'gemini-cli',
  'opencode',
  'gemini',
])

const MOVED_SECTIONS: Record<string, [string, string]> = {
  'agent-setup#desktop-workflow': ['agent-setup', '#desktop-matrix'],
  'agent-setup#mobile-quickstart': ['mobile-clients', '#steps'],
  'agent-setup#mobile-matrix': ['mobile-clients', '#overview'],
  'client-tools#address': ['authentication', '#address'],
}

function splitInlineCode(text: string): Array<{ text: string; code: boolean }> {
  const parts = text.split(/(`[^`]+`)/g)
  return parts.filter(Boolean).map((part) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2
      ? { text: part.slice(1, -1), code: true }
      : { text: part, code: false },
  )
}

function renderInlineText(text: string) {
  return splitInlineCode(text).map((seg, idx) =>
    seg.code ? (
      <code key={idx} className="oh-doc-inline-code">
        {seg.text}
      </code>
    ) : (
      <span key={idx}>{seg.text}</span>
    ),
  )
}

function isDocEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}

export function DocsPage() {
  const { slug } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl)
  const siteName = useAppStore((s) => s.siteName)
  const isSubsite = useAppStore((s) => s.isSubsite)

  const [query, setQuery] = useState('')
  const [clientMode, setClientMode] = useState<'desktop' | 'cli'>(() =>
    readStorageString('local', 'ohlao:pref:docs-client-mode', 'desktop') === 'cli' ? 'cli' : 'desktop',
  )

  useEffect(() => {
    writeStorageString('local', 'ohlao:pref:docs-client-mode', clientMode)
  }, [clientMode])
  const [menuOpen, setMenuOpen] = useState(false)
  const [sectionId, setSectionId] = useState('')

  const searchRef = useRef<HTMLInputElement | null>(null)
  const sidebarRef = useRef<HTMLElement | null>(null)
  const menuBtnRef = useRef<HTMLButtonElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)

  const origin = resolveRuntimeOrigin()
  const activeApiBase = useMemo(() => resolveApiBase(apiBaseUrl || '', origin), [apiBaseUrl, origin])
  const brandName = useMemo(() => resolveBrandName(siteName, undefined, isSubsite), [isSubsite, siteName])
  const catalog = useMemo(
    () => docsDomain.getDocsCatalog(activeApiBase, isSubsite, brandName),
    [activeApiBase, brandName, isSubsite],
  )

  const orderedPages = useMemo(
    () => DOC_TABS.flatMap((g) => g.ids.flatMap((id) => catalog.byId.get(id) ?? [])),
    [catalog],
  )

  const requested = slug?.trim() || searchParams.get('page')?.trim() || 'quick-start'
  const page: DocPage | undefined = catalog.byId.get(requested)
  const activeGroup = useMemo(
    () => DOC_TABS.find((g) => g.ids.includes(requested)),
    [requested],
  )

  const [expanded, setExpanded] = useState<Set<DocTabKey>>(
    () => new Set<DocTabKey>([activeGroup?.key || 'start']),
  )

  useEffect(() => {
    setMenuOpen(false)
    setQuery('')
    if (activeGroup) {
      setExpanded((prev) => {
        if (prev.has(activeGroup.key)) return prev
        const next = new Set(prev)
        next.add(activeGroup.key)
        return next
      })
    }
    if (!location.hash && typeof window !== 'undefined') {
      window.scrollTo(0, 0)
    }
  }, [requested, activeGroup, location.hash])

  useEffect(() => {
    if (!location.hash || !page) return
    const moved = MOVED_SECTIONS[requested + location.hash]
    if (moved) {
      void navigate(`/docs/${moved[0]}${moved[1]}`, { replace: true })
      return
    }
    const id = location.hash.slice(1)
    if (!page.sections.some((s) => s.id === id)) return
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [location.hash, location.search, navigate, page, requested])

  useEffect(() => {
    const updateToc = () => {
      const list = page?.sections || []
      if (!list.length) {
        setSectionId('')
        return
      }
      const current = list
        .filter((s) => (document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity) <= 135)
        .at(-1)
      const bottom =
        window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      setSectionId((bottom ? list.at(-1) : current || list[0])?.id || '')
    }
    updateToc()
    window.addEventListener('scroll', updateToc, { passive: true })
    return () => window.removeEventListener('scroll', updateToc)
  }, [page])

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
      if (event.key === 'Escape' && (menuOpen || sidebarRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        setQuery('')
        setMenuOpen(false)
        if (menuBtnRef.current?.offsetWidth) menuBtnRef.current.focus()
        else searchRef.current?.focus()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setMenuOpen(Boolean(menuBtnRef.current?.offsetWidth))
        requestAnimationFrame(() => {
          searchRef.current?.focus()
          searchRef.current?.select()
        })
        return
      }
      if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        !isDocEditableTarget(event.target)
      ) {
        event.preventDefault()
        setMenuOpen(Boolean(menuBtnRef.current?.offsetWidth))
        requestAnimationFrame(() => {
          searchRef.current?.focus()
          searchRef.current?.select()
        })
      }
    }
    document.addEventListener('keydown', onShortcut)
    return () => document.removeEventListener('keydown', onShortcut)
  }, [menuOpen])

  // Upgrade legacy /docs?page=<slug> to /docs/<slug>
  const legacySlug = searchParams.get('page')?.trim()
  if (!slug && legacySlug && catalog.byId.has(legacySlug)) {
    return <Navigate to={`/docs/${legacySlug}`} replace />
  }

  const index = orderedPages.findIndex((p) => p.id === page?.id)
  const previous = index > 0 ? orderedPages[index - 1] : undefined
  const next = index >= 0 && index < orderedPages.length - 1 ? orderedPages[index + 1] : undefined

  const term = query.trim().toLowerCase()
  const groups = DOC_TABS.map((group) => ({
    ...group,
    open: Boolean(term) || expanded.has(group.key),
    pages: group.ids.flatMap((id) => {
      const item = catalog.byId.get(id)
      if (!item) return []
      return !term ||
        SHORT_TITLES[id]?.toLowerCase().includes(term) ||
        SHORT_TITLES_EN[id]?.toLowerCase().includes(term) ||
        docSearchText(item).includes(term)
        ? [item]
        : []
    }),
  })).filter((g) => g.pages.length > 0)

  const matchCount = groups.reduce((total, g) => total + g.pages.length, 0)
  const resultCount = isZh
    ? `找到 ${matchCount} 篇文档`
    : `${matchCount} ${matchCount === 1 ? 'match' : 'matches'}`

  const documentText = page
    ? [
        page.title,
        page.description,
        ...page.sections.map((s) =>
          [
            s.title,
            ...s.text,
            s.byClient?.[clientMode],
            ...(s.steps || []),
            ...(s.table?.rows.map((row) => row.join('  ')) || []),
            ...(s.code?.map((c) => c.code) || []),
          ]
            .filter(Boolean)
            .join('\n'),
        ),
      ].join('\n\n')
    : ''

  const toggleGroup = (key: DocTabKey) => {
    setExpanded((prev) => {
      const nextSet = new Set(prev)
      if (nextSet.has(key)) nextSet.delete(key)
      else nextSet.add(key)
      return nextSet
    })
  }

  const navigateResults = (event: React.KeyboardEvent) => {
    if (!query.trim() || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return
    }
    if (!['Enter', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    const links = Array.from(sidebarRef.current?.querySelectorAll<HTMLAnchorElement>('.oh-doc-items a') ?? [])
    const idx = links.indexOf(event.target as HTMLAnchorElement)
    if (!links.length || (idx < 0 && event.target !== searchRef.current)) return
    if (event.key === 'Enter') {
      if (idx >= 0) return
      event.preventDefault()
      const match = links.find((l) => l.textContent?.trim().toLowerCase() === term) ?? links[0]
      match.click()
      return
    }
    event.preventDefault()
    const nextIdx = idx < 0 && event.key === 'ArrowUp' ? links.length - 1 : idx + (event.key === 'ArrowDown' ? 1 : -1)
    const target = links[nextIdx] || searchRef.current
    target?.focus()
  }

  return (
    <PublicSiteLayout label="DOCS · 04">
      <div className="oh-doc-mobile">
        <button
          ref={menuBtnRef}
          type="button"
          aria-controls="docs-directory"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? (isZh ? '收起文档目录' : 'Hide menu') : isZh ? '文档目录' : 'Contents'}
        </button>
        <PearlSelect
          className="oh-doc-mobile-select"
          ariaLabel={isZh ? '选择文档' : 'Select doc'}
          value={requested}
          options={orderedPages.map((p) => ({
            value: p.id,
            label: (isZh ? SHORT_TITLES[p.id] : SHORT_TITLES_EN[p.id]) || p.title,
          }))}
          onChange={(nextSlug) => {
            void navigate(`/docs/${nextSlug}`)
          }}
        />
      </div>

      <div className="oh-doc-layout">
        <aside
          id="docs-directory"
          ref={sidebarRef}
          className={`oh-doc-sidebar${menuOpen ? ' is-open' : ''}`}
          onKeyDown={navigateResults}
        >
          <div className="oh-doc-search">
            <Search size={14} />
            <input
              ref={searchRef}
              value={query}
              aria-controls="docs-results"
              aria-label={isZh ? '搜索文档' : 'Search docs'}
              placeholder={isZh ? '搜索文档' : 'Search docs'}
              type="search"
              onChange={(e) => setQuery(e.target.value)}
            />
            {!query ? <kbd>Ctrl K</kbd> : null}
            {query ? (
              <button
                type="button"
                className="oh-doc-search-clear"
                aria-label={isZh ? '清空搜索' : 'Clear search'}
                onClick={() => {
                  setQuery('')
                  searchRef.current?.focus()
                }}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          <p className="oh-doc-results-count" role="status">
            {query.trim() ? resultCount : ''}
          </p>

          <nav id="docs-results" aria-label={isZh ? '文档目录' : 'Documentation'}>
            {groups.map((group) => {
              const GroupIcon = group.icon
              return (
                <section key={group.key}>
                  <button
                    type="button"
                    className="oh-doc-group"
                    aria-controls={`docs-group-${group.key}`}
                    aria-expanded={group.open}
                    disabled={Boolean(query.trim())}
                    onClick={() => toggleGroup(group.key)}
                  >
                    <GroupIcon size={16} />
                    {isZh ? group.zh : group.en}
                    <ChevronRight size={14} />
                  </button>
                  <div
                    id={`docs-group-${group.key}`}
                    className="oh-doc-disclosure"
                    data-open={group.open ? 'true' : 'false'}
                    inert={!group.open}
                  >
                    <div className="oh-doc-items">
                      {group.pages.map((p) => (
                        <PlaneLink
                          key={p.id}
                          to={`/docs/${p.id}`}
                          aria-current={requested === p.id ? 'page' : undefined}
                          onClick={(e) => {
                            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return
                            setMenuOpen(false)
                            setQuery('')
                            if (!e.detail) {
                              requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
                            }
                          }}
                        >
                          {DOC_ICONS[p.id] ? <ModelIcon model={DOC_ICONS[p.id]} size="16px" /> : null}
                          {(isZh ? SHORT_TITLES[p.id] : SHORT_TITLES_EN[p.id]) || p.title}
                        </PlaneLink>
                      ))}
                    </div>
                  </div>
                </section>
              )
            })}
            {!groups.length ? (
              <p className="oh-doc-no-results">
                {isZh ? '试试工具名或协议名。' : 'Try a tool or protocol name.'}
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    searchRef.current?.focus()
                  }}
                >
                  {isZh ? '清除搜索' : 'Clear'}
                </button>
              </p>
            ) : null}
          </nav>
        </aside>

        {page ? (
          <article className="oh-doc-article">
            <header className="oh-doc-heading">
              <div className="oh-doc-meta-row">
                <p>
                  {isZh ? '开发文档' : 'Docs'} <ChevronRight size={13} />{' '}
                  {isZh ? activeGroup?.zh : activeGroup?.en}
                </p>
                <PublicCopy value={documentText} label={isZh ? '本页' : 'page'} />
              </div>
              <h1 ref={titleRef} tabIndex={-1}>
                {page.title}
              </h1>
              <p className="oh-doc-lead">{page.description}</p>

              {page.id === 'codex' ? (
                <div className="oh-doc-platform" role="group" aria-label={isZh ? 'Codex 客户端' : 'Codex client'}>
                  <button
                    type="button"
                    aria-pressed={clientMode === 'desktop'}
                    onClick={() => setClientMode('desktop')}
                  >
                    <Monitor size={16} />
                    {isZh ? '桌面端' : 'Desktop'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={clientMode === 'cli'}
                    onClick={() => setClientMode('cli')}
                  >
                    <Terminal size={16} />
                    {isZh ? '命令行 CLI' : 'CLI'}
                  </button>
                </div>
              ) : !HIDE_BASE_URL_IDS.has(page.id) ? (
                <div className="oh-doc-base">
                  <code>{activeApiBase}/v1</code>
                  <PublicCopy value={`${activeApiBase}/v1`} label="Base URL" />
                  <PlaneLink to="/keys">
                    {isZh ? '获取密钥' : 'API Keys'}
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                </div>
              ) : null}

              {!isZh ? (
                <p className="oh-doc-locale-note">
                  Note: Detailed guide content is currently maintained in Chinese; endpoint URLs and code examples above work universally.
                </p>
              ) : null}
            </header>

            {page.sections.map((section) => {
              const paragraphs = section.byClient ? [section.byClient[clientMode]] : section.text
              const isAddressTable =
                section.id === 'desktop-matrix' || (page.id === 'mobile-clients' && section.id === 'overview')
              return (
                <section key={section.id} id={section.id} className="oh-doc-section">
                  <h2>
                    <a href={`#${section.id}`}>
                      {section.title}
                      <span className="oh-doc-anchor" aria-hidden="true">
                        #
                      </span>
                    </a>
                  </h2>
                  {paragraphs.map((paragraph, pIdx) => (
                    <p key={pIdx}>{renderInlineText(paragraph)}</p>
                  ))}
                  {section.steps?.length ? (
                    <ol className="oh-doc-steps">
                      {section.steps.map((step, sIdx) => (
                        <li key={sIdx}>{renderInlineText(step)}</li>
                      ))}
                    </ol>
                  ) : null}
                  {section.table ? (
                    <div
                      className={`oh-doc-table-wrap${isAddressTable ? ' oh-doc-addresses' : ''}`}
                      role="region"
                      aria-label={section.title}
                      tabIndex={0}
                    >
                      <table>
                        <caption className="sr-only">{section.title}</caption>
                        <thead>
                          <tr>
                            {section.table.headers.map((heading) => (
                              <th key={heading} scope="col">
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {section.table.rows.map((row, rowIndex) => (
                            <tr key={rowIndex}>
                              {row.map((cell, cellIndex) => {
                                const isBaseCell =
                                  cell === activeApiBase ||
                                  cell === `${activeApiBase}/v1` ||
                                  cell === `${activeApiBase}/v1beta`
                                const isCodexGatewayCopy =
                                  page.id === 'codex' &&
                                  section.id === 'gateway' &&
                                  cellIndex === 1 &&
                                  ['Base URL', '环境变量'].includes(row[0] || '')
                                const isExamplePathCell =
                                  (page.id === 'mobile-clients' && section.id === 'overview' && cellIndex === 2) ||
                                  section.table!.headers[cellIndex] === '最终路径示例'
                                const codexCopyLabel =
                                  row[0] === '环境变量'
                                    ? isZh
                                      ? '环境变量'
                                      : 'Environment variable'
                                    : row[0] || 'Value'
                                return (
                                  <td
                                    key={cellIndex}
                                    data-label={section.table!.headers[cellIndex]}
                                    data-col-role={isExamplePathCell ? 'example-path' : undefined}
                                  >
                                    {section.id === 'desktop-matrix' &&
                                    cellIndex === 0 &&
                                    section.links?.[rowIndex] ? (
                                      <PlaneLink className="oh-doc-tool-link" to={section.links[rowIndex].to}>
                                        {cell} <ArrowRight size={13} />
                                      </PlaneLink>
                                    ) : (
                                      <>
                                        {renderInlineText(cell)}
                                        {isBaseCell ? (
                                          <PublicCopy compact value={cell} label="Base URL" />
                                        ) : isCodexGatewayCopy ? (
                                          <PublicCopy
                                            compact
                                            value={cell.replace(/`/g, '')}
                                            label={codexCopyLabel}
                                          />
                                        ) : null}
                                      </>
                                    )}
                                  </td>
                                )
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  {page.id === 'codex' && section.id === 'gateway' ? (
                    <p className="oh-doc-note">
                      <Info size={15} aria-hidden="true" />
                      {isZh
                        ? '环境变量栏只填变量名，请勿粘贴密钥原文。'
                        : 'Enter only the environment variable name here, not the raw API key.'}
                    </p>
                  ) : null}
                  {section.code?.length ? <DocCodeBlock examples={section.code} /> : null}
                  {section.downloads?.length ? (
                    <div className="oh-doc-downloads">
                      {section.downloads.map((dl, dlIndex) => (
                        <a
                          key={dl.href}
                          className={`oh-doc-download-btn${dlIndex === 0 ? ' is-primary' : ''}`}
                          href={dl.href}
                          download={dl.filename || undefined}
                        >
                          <Download size={15} />
                          <span className="oh-doc-download-text">
                            <strong>{dl.label}</strong>
                            {dl.meta ? <small>{dl.meta}</small> : null}
                          </span>
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {section.links?.length && section.id !== 'desktop-matrix' ? (
                    <div className="oh-doc-links">
                      {section.links.map((link) => (
                        <PlaneLink key={link.to + link.label} to={link.to}>
                          {link.label}
                          <ArrowRight size={14} />
                        </PlaneLink>
                      ))}
                    </div>
                  ) : null}
                  {section.resources?.length ? (
                    <div className="oh-doc-resources">
                      {section.resources.map((resource) => (
                        <a
                          key={resource.href}
                          href={resource.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {resource.label} ↗
                        </a>
                      ))}
                    </div>
                  ) : null}
                </section>
              )
            })}

            <nav className="oh-doc-pagination" aria-label={isZh ? '文档翻页' : 'Doc pagination'}>
              {previous ? (
                <PlaneLink className="oh-doc-page-card" to={`/docs/${previous.id}`}>
                  <ArrowLeft size={15} />
                  <span>
                    <small>{isZh ? '上一篇' : 'Previous'}</small>
                    <strong>{previous.title}</strong>
                  </span>
                </PlaneLink>
              ) : (
                <span className="oh-doc-page-spacer" aria-hidden="true" />
              )}
              {next ? (
                <PlaneLink className="oh-doc-page-card oh-doc-next" to={`/docs/${next.id}`}>
                  <span>
                    <small>{isZh ? '下一篇' : 'Next'}</small>
                    <strong>{next.title}</strong>
                  </span>
                  <ArrowRight size={15} />
                </PlaneLink>
              ) : null}
            </nav>
          </article>
        ) : (
          <article className="oh-doc-article">
            <h1>{isZh ? '没有找到这篇文档' : 'Document not found'}</h1>
            <p>{isZh ? '链接可能已变更，请从目录选择。' : 'Choose a page from the directory.'}</p>
            <PlaneLink className="oh-site-button" to="/docs/quick-start">
              {isZh ? '快速开始' : 'Quick start'}
            </PlaneLink>
          </article>
        )}

        {page ? (
          <aside className="oh-doc-toc">
            <div className="oh-doc-toc-panel">
              <span className="oh-doc-toc-title">
                <List size={16} />
                {isZh ? '本页目录' : 'On this page'}
              </span>
              <div className="oh-doc-toc-list">
                {page.sections.map((section) => (
                  <a
                    key={section.id}
                    aria-current={sectionId === section.id ? 'location' : undefined}
                    href={`#${section.id}`}
                  >
                    {section.title}
                  </a>
                ))}
              </div>
            </div>
            <div className="oh-doc-toc-card">
              <p>{isZh ? '准备好开始调用了吗？' : 'Ready to start building?'}</p>
              <PlaneLink to="/keys" className="oh-doc-toc-cta">
                {isZh ? '创建 API 密钥' : 'Create API Key'} <ArrowUpRight size={13} />
              </PlaneLink>
              <PlaneLink to="/catalog" className="oh-doc-toc-sub">
                {isZh ? '浏览模型广场与倍率 →' : 'Explore models & rates →'}
              </PlaneLink>
            </div>
          </aside>
        ) : null}
      </div>
    </PublicSiteLayout>
  )
}
