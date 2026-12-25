<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
defineOptions({ name: 'PublicDocs' })
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getActivePinia } from 'pinia'
import { Search, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, ChevronRight, Cpu, Download, Info, Laptop, List, Monitor, Terminal, Workflow, ShieldCheck, X } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import PublicSiteLayout from './PublicSiteLayout.vue'
import PublicCopy from './PublicCopy.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import DocCodeBlock from './DocCodeBlock.vue'
import { usePublicSite } from './siteConfig'
import { buildDocs, docSearchText } from './docs'
import { setActivePublicDocSeo } from '@/utils/seoHead'
import './docs.css'
const route = useRoute(), router = useRouter()
const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const activePinia = getActivePinia()
const appStore = activePinia ? useAppStore() : null
const injectedIsSubsite = typeof window !== 'undefined' && Boolean((window as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__?.is_subsite)
const isSubsite = computed(() => Boolean(appStore?.isSubsite || injectedIsSubsite))
const { apiBase } = usePublicSite()
const activeApiBase = computed(() => apiBase.value)
const docsById = computed(() => new Map(buildDocs(activeApiBase.value, { isSubsite: isSubsite.value }).map(doc => [doc.id, doc])))
const query = ref(''), menuOpen = ref(false)
const isDocsRoutePath = computed(() => {
  const clean = route.path.replace(/\/+$/, '') || '/'
  return clean === '/docs' || (clean.startsWith('/docs/') && clean !== '/docs/batch-image')
})
const explicitSlug = computed(() => {
  const paramSlug = typeof route.params.slug === 'string' ? route.params.slug.trim() : ''
  if (paramSlug) return paramSlug
  const querySlug = typeof route.query.page === 'string' ? route.query.page.trim() : ''
  return querySlug
})
const requested = computed(() => explicitSlug.value || 'quick-start')
const page = computed(() => docsById.value.get(requested.value))
const index = computed(() => pages.value.findIndex(p => p.id === page.value?.id))
const previous = computed(() => pages.value[index.value - 1]), next = computed(() => pages.value[index.value + 1])

type DocTabKey = 'start' | 'clients' | 'agent' | 'workflow' | 'api' | 'account'
const DOC_TABS: Array<{ key: DocTabKey; zh: string; en: string; icon: typeof BookOpen; ids: string[] }> = [
  { key: 'start', zh: '快速上手', en: 'Quickstart', icon: BookOpen, ids: ['introduction', 'quick-start', 'authentication', 'models', 'client-tools'] },
  { key: 'agent', zh: '编程工具', en: 'Agents & CLI', icon: Terminal, ids: ['agent-setup', 'codex', 'claude-code', 'gemini-cli', 'opencode', 'cursor', 'cline', 'roo-code'] },
  { key: 'clients', zh: '客户端', en: 'Clients', icon: Laptop, ids: ['ohlao-assistant', 'cherry-studio', 'chatbox', 'mobile-clients'] },
  { key: 'workflow', zh: '工作流与自托管', en: 'Workflows', icon: Workflow, ids: ['open-webui', 'dify', 'n8n', 'sdk-tools'] },
  { key: 'api', zh: 'API 与多模态', en: 'APIs & Media', icon: Cpu, ids: ['chat-completions', 'responses', 'messages', 'gemini', 'streaming', 'tools', 'vision', 'structured-output', 'embeddings', 'image-generation', 'video-generation', 'voice'] },
  { key: 'account', zh: '站内与排错', en: 'Account & Debug', icon: ShieldCheck, ids: ['concepts', 'account', 'api-keys', 'wallet', 'usage-records', 'membership', 'points-guide', 'affiliate-guide', 'errors'] },
]

// Keep the selector and previous/next links in sidebar order, including tenant-specific omissions.
const pages = computed(() => DOC_TABS.flatMap(group => group.ids.flatMap(id => docsById.value.get(id) ?? [])))
const clientMode = ref<'desktop' | 'cli'>('desktop')
const documentText = computed(() => {
  const doc = page.value
  if (!doc) return ''
  const sections = doc.sections.map(s => [
    s.title, ...s.text, s.byClient?.[clientMode.value], ...(s.steps || []),
    ...(s.table?.rows.map(row => row.join('  ')) || []), ...(s.code?.map(c => c.code) || []),
    ...(s.links?.map(l => l.label + ' ' + new URL(l.to, window.location.origin).href) || []),
    ...(s.resources?.map(r => r.label + ' ' + r.href) || []),
    ...(s.downloads?.map(d => d.label + ' ' + new URL(d.href, window.location.origin).href) || []),
  ].filter(Boolean).join('\n'))
  return [doc.title, doc.description, ...sections].join('\n\n')
})
const shortTitles: Record<string, string> = {
  'agent-setup': 'Agent 接入速查', codex: 'Codex', 'claude-code': 'Claude Code', 'gemini-cli': 'Gemini CLI',
  opencode: 'OpenCode / OpenClaw', 'ohlao-assistant': 'OHLAO 助手', 'mobile-clients': '手机聊天 App',
  'sdk-tools': 'SDK 与调试', concepts: '常用术语', vision: '图片理解', embeddings: '向量与知识库',
}
const icons: Record<string,string> = { codex:'gpt', 'claude-code':'claude', 'gemini-cli':'gemini' }
const activeGroup = computed(() => DOC_TABS.find(g => g.ids.includes(requested.value)))
const expanded = ref(new Set<DocTabKey>([activeGroup.value?.key || 'start']))
const groups = computed(() => {
  const term = query.value.trim().toLowerCase()
  return DOC_TABS.map(group => ({
    ...group,
    open: !!term || expanded.value.has(group.key),
    pages: group.ids.flatMap(id => {
      const item = docsById.value.get(id)
      return item && (!term || shortTitles[id]?.toLowerCase().includes(term) || docSearchText(item).includes(term)) ? [item] : []
    }),
  })).filter(group => group.pages.length > 0)
})
function toggle(key: DocTabKey) {
  if (expanded.value.has(key)) expanded.value.delete(key)
  else expanded.value.add(key)
}
const search = ref<HTMLInputElement>()
const sidebar = ref<HTMLElement>()
const menuButton = ref<HTMLButtonElement>()
const resultCount = computed(() => {
  const count = groups.value.reduce((total, group) => total + group.pages.length, 0)
  return isZh.value ? `找到 ${count} 篇文档` : `${count} ${count === 1 ? 'match' : 'matches'}`
})
const title = ref<HTMLHeadingElement>()
function clearSearch() {
  query.value = ''
  search.value?.focus()
}
function navigateResults(event: KeyboardEvent) {
  if (!query.value.trim() || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (!['Enter', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
  const links = Array.from(sidebar.value?.querySelectorAll<HTMLAnchorElement>('.oh-doc-items a') ?? [])
  const index = links.indexOf(event.target as HTMLAnchorElement)
  if (!links.length || (index < 0 && event.target !== search.value)) return
  if (event.key === 'Enter') {
    if (index >= 0) return
    event.preventDefault()
    const term = query.value.trim().toLowerCase()
    const match = links.find(link => link.textContent?.trim().toLowerCase() === term) ?? links[0]
    match.click()
    return
  }
  event.preventDefault()
  const next = index < 0 && event.key === 'ArrowUp' ? links.length - 1 : index + (event.key === 'ArrowDown' ? 1 : -1)
  const target = links[next] || search.value
  target?.focus()
}
function selectDocument(event: MouseEvent) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
  menuOpen.value = false
  query.value = ''
  if (!event.detail) requestAnimationFrame(() => title.value?.focus({ preventScroll: true }))
}
function isDocEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}
function shortcut(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
  if (event.key === 'Escape' && (menuOpen.value || sidebar.value?.contains(document.activeElement))) {
    event.preventDefault()
    query.value = ''
    menuOpen.value = false
    if (menuButton.value?.offsetWidth) menuButton.value.focus()
    else search.value?.focus()
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    menuOpen.value = Boolean(menuButton.value?.offsetWidth)
    void nextTick(() => { search.value?.focus(); search.value?.select() })
    return
  }
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !isDocEditableTarget(event.target)) {
    event.preventDefault()
    menuOpen.value = Boolean(menuButton.value?.offsetWidth)
    void nextTick(() => { search.value?.focus(); search.value?.select() })
  }
}
const sectionId = ref('')
function updateToc() {
  const list = page.value?.sections || []
  const current = list.filter(s => (document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity) <= 135).at(-1)
  const bottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
  sectionId.value = (bottom ? list.at(-1) : current || list[0])?.id || ''
}
onMounted(() => {
  document.addEventListener('keydown', shortcut)
  window.addEventListener('scroll', updateToc, { passive: true })
  updateToc()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', shortcut)
  window.removeEventListener('scroll', updateToc)
  setActivePublicDocSeo(null)
})
watch(
  [explicitSlug, page],
  ([slug, doc]) => {
    if (!slug) {
      setActivePublicDocSeo(null)
      return
    }
    setActivePublicDocSeo(
      doc
        ? { slug: doc.id, title: doc.title, description: doc.description, found: true }
        : { slug, title: '', description: '', found: false },
    )
  },
  { immediate: true },
)
const movedSections: Record<string, [string, string]> = {
  'agent-setup#desktop-workflow': ['agent-setup', '#desktop-matrix'],
  'agent-setup#mobile-quickstart': ['mobile-clients', '#steps'],
  'agent-setup#mobile-matrix': ['mobile-clients', '#overview'],
  'client-tools#address': ['authentication', '#address'],
}
watch(() => route.fullPath, async (_, __, onCleanup) => {
  if (!isDocsRoutePath.value) return
  // Upgrade legacy /docs?page=<slug> links cleanly to /docs/<slug> during SPA navigation.
  if (route.path.replace(/\/+$/, '') === '/docs' && typeof route.query.page === 'string' && docsById.value.has(route.query.page)) {
    const restQuery = { ...route.query }
    delete restQuery.page
    const targetSlug = route.query.page
    const moved = route.hash ? movedSections[targetSlug + route.hash] : undefined
    await router.replace({
      path: `/docs/${moved ? moved[0] : targetSlug}`,
      query: restQuery,
      hash: moved ? moved[1] : route.hash,
    })
    return
  }
  if (!route.hash) return
  const moved = movedSections[requested.value + route.hash]
  if (moved) {
    await router.replace({ path: `/docs/${moved[0]}`, query: route.query, hash: moved[1] })
    return
  }
  const id = route.hash.slice(1)
  if (!page.value?.sections.some(section => section.id === id)) return
  // The global router resets scroll on navigation. Align the section after that reset.
  const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
  onCleanup(() => cancelAnimationFrame(frame))
}, { immediate: true, flush: 'post' })
watch(requested, async () => {
  if (!isDocsRoutePath.value) return
  menuOpen.value = false
  query.value = ''
  if (activeGroup.value) expanded.value.add(activeGroup.value.key)
  await nextTick()
  if (!route.hash) window.scrollTo(0, 0)
  updateToc()
})
function jump(id: string) { void router.push(`/docs/${id}`) }
function splitInlineCode(text: string): Array<{ text: string; code: boolean }> {
  const parts = text.split(/(`[^`]+`)/g)
  return parts.filter(Boolean).map((part) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2
      ? { text: part.slice(1, -1), code: true }
      : { text: part, code: false },
  )
}
</script>
<template>
  <PublicSiteLayout label="DOCS · 04">
    <div class="oh-doc-mobile"><button ref="menuButton" aria-controls="docs-directory" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">{{ menuOpen ? (isZh ? '收起文档目录' : 'Hide menu') : (isZh ? '文档目录' : 'Contents') }}</button><select :aria-label="isZh ? '选择文档' : 'Select doc'" :value="requested" @change="jump(($event.target as HTMLSelectElement).value)"><option v-for="p in pages" :key="p.id" :value="p.id">{{ p.title }}</option></select></div>
    <div class="oh-doc-layout">
      <aside id="docs-directory" ref="sidebar" class="oh-doc-sidebar" @keydown="navigateResults" :class="{ 'is-open': menuOpen }">
        <div class="oh-doc-search">
          <Search :size="14" />
          <input ref="search" v-model="query" aria-controls="docs-results" :aria-label="isZh ? '搜索文档' : 'Search docs'" :placeholder="isZh ? '搜索文档' : 'Search docs'" type="search" />
          <kbd v-if="!query">Ctrl K</kbd>
          <button v-if="query" type="button" class="oh-doc-search-clear" :aria-label="isZh ? '清空搜索' : 'Clear search'" @click="clearSearch"><X :size="13" /></button>
        </div>
        <p class="oh-doc-results-count" role="status">{{ query.trim() ? resultCount : '' }}</p>
        <nav id="docs-results" :aria-label="isZh ? '文档目录' : 'Documentation'">
          <section v-for="group in groups" :key="group.key">
            <button type="button" class="oh-doc-group" :aria-controls="`docs-group-${group.key}`" :aria-expanded="group.open" :disabled="!!query.trim()" @click="toggle(group.key)">
              <component :is="group.icon" :size="16" />{{ isZh ? group.zh : group.en }}
              <ChevronRight :size="14" />
            </button>
            <div :id="`docs-group-${group.key}`" class="oh-doc-disclosure" :inert="!group.open">
              <div class="oh-doc-items">
                <RouterLink v-for="p in group.pages" :key="p.id" :to="`/docs/${p.id}`" :aria-current="requested === p.id ? 'page' : undefined" @click="selectDocument">
                  <ModelIcon v-if="icons[p.id]" :model="icons[p.id]" size="16px" />{{ shortTitles[p.id] || p.title }}
                </RouterLink>
              </div>
            </div>
          </section>
          <p v-if="!groups.length" class="oh-doc-no-results">{{ isZh ? '试试工具名或协议名。' : 'Try a tool or protocol name.' }}<button type="button" @click="clearSearch">{{ isZh ? '清除搜索' : 'Clear' }}</button></p>
        </nav>
      </aside>
      <article v-if="page" class="oh-doc-article">
        <header class="oh-doc-heading">
          <div class="oh-doc-meta-row">
            <p>{{ isZh ? '开发文档' : 'Docs' }} <ChevronRight :size="13" /> {{ isZh ? activeGroup?.zh : activeGroup?.en }}</p>
            <PublicCopy :value="documentText" label="本页" />
          </div>
          <h1 ref="title" tabindex="-1">{{ page.title }}</h1>
          <p class="oh-doc-lead">{{ page.description }}</p>
          <div v-if="page.id === 'codex'" class="oh-doc-platform" role="group" aria-label="Codex 客户端">
            <button type="button" :aria-pressed="clientMode === 'desktop'" @click="clientMode = 'desktop'"><Monitor :size="16" />{{ isZh ? '桌面端' : 'Desktop' }}</button>
            <button type="button" :aria-pressed="clientMode === 'cli'" @click="clientMode = 'cli'"><Terminal :size="16" />{{ isZh ? '命令行 CLI' : 'CLI' }}</button>
          </div>
          <div v-else-if="!['agent-setup', 'client-tools', 'mobile-clients', 'claude-code', 'gemini-cli', 'opencode', 'gemini'].includes(page.id)" class="oh-doc-base">
            <code>{{ activeApiBase }}/v1</code><PublicCopy :value="activeApiBase + '/v1'" label="Base URL" />
            <RouterLink to="/keys">{{ isZh ? '获取密钥' : 'API Keys' }}<ArrowUpRight :size="13" /></RouterLink>
          </div>
          <p v-if="!isZh" class="oh-doc-locale-note">Note: Detailed guide content is currently maintained in Chinese; endpoint URLs and code examples above work universally.</p>
        </header>
        <section v-for="section in page.sections" :id="section.id" :key="section.id" class="oh-doc-section">
          <h2><a :href="`#${section.id}`">{{ section.title }}<span class="oh-doc-anchor" aria-hidden="true">#</span></a></h2>
          <p v-for="paragraph in section.byClient ? [section.byClient[clientMode]] : section.text" :key="paragraph">
            <template v-for="(seg, sIdx) in splitInlineCode(paragraph)" :key="sIdx">
              <code v-if="seg.code" class="oh-doc-inline-code">{{ seg.text }}</code>
              <template v-else>{{ seg.text }}</template>
            </template>
          </p>
          <ol v-if="section.steps" class="oh-doc-steps">
            <li v-for="step in section.steps" :key="step">
              <template v-for="(seg, sIdx) in splitInlineCode(step)" :key="sIdx">
                <code v-if="seg.code" class="oh-doc-inline-code">{{ seg.text }}</code>
                <template v-else>{{ seg.text }}</template>
              </template>
            </li>
          </ol>
          <div v-if="section.table" class="oh-doc-table-wrap" :class="{ 'oh-doc-addresses': section.id === 'desktop-matrix' || (page.id === 'mobile-clients' && section.id === 'overview') }" role="region" :aria-label="section.title" tabindex="0">
            <table>
              <caption class="sr-only">{{ section.title }}</caption>
              <thead><tr><th v-for="heading in section.table.headers" :key="heading" scope="col">{{ heading }}</th></tr></thead>
              <tbody>
                <tr v-for="(row, rowIndex) in section.table.rows" :key="rowIndex">
                  <td v-for="(cell, cellIndex) in row" :key="cellIndex" :data-label="section.table.headers[cellIndex]">
                    <RouterLink v-if="section.id === 'desktop-matrix' && cellIndex === 0 && section.links?.[rowIndex]" class="oh-doc-tool-link" :to="section.links[rowIndex].to">
                      {{ cell }} <ArrowRight :size="13" />
                    </RouterLink>
                    <template v-else>
                      <template v-for="(seg, sIdx) in splitInlineCode(cell)" :key="sIdx"><code v-if="seg.code" class="oh-doc-inline-code">{{ seg.text }}</code><template v-else>{{ seg.text }}</template></template>
                      <PublicCopy v-if="cell === activeApiBase || cell === activeApiBase + '/v1' || cell === activeApiBase + '/v1beta'" compact :value="cell" label="Base URL" />
                      <PublicCopy v-else-if="page.id === 'codex' && section.id === 'gateway' && cellIndex === 1 && ['Base URL','环境变量'].includes(row[0])" compact :value="cell.replace(/`/g,'')" :label="row[0]" />
                    </template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="page.id === 'codex' && section.id === 'gateway'" class="oh-doc-note"><Info :size="15" />环境变量栏只填变量名，请勿粘贴密钥原文。</p>
          <DocCodeBlock v-if="section.code" :examples="section.code" />
          <div v-if="section.downloads?.length" class="oh-doc-downloads">
            <a v-for="(dl, dlIndex) in section.downloads" :key="dl.href" class="oh-doc-download-btn" :class="{ 'is-primary': dlIndex === 0 }" :href="dl.href" :download="dl.filename || undefined">
              <Download :size="15" />
              <span class="oh-doc-download-text"><strong>{{ dl.label }}</strong><small v-if="dl.meta">{{ dl.meta }}</small></span>
            </a>
          </div>
          <div v-if="section.links && section.id !== 'desktop-matrix'" class="oh-doc-links"><RouterLink v-for="link in section.links" :key="link.to" :to="link.to">{{ link.label }}<ArrowRight :size="14" /></RouterLink></div>
          <div v-if="section.resources" class="oh-doc-resources"><a v-for="resource in section.resources" :key="resource.href" :href="resource.href" target="_blank" rel="noopener noreferrer">{{ resource.label }} ↗</a></div>
        </section>
        <nav class="oh-doc-pagination" :aria-label="isZh ? '文档翻页' : 'Doc pagination'">
          <RouterLink v-if="previous" class="oh-doc-page-card" :to="`/docs/${previous.id}`">
            <ArrowLeft :size="15" />
            <span><small>{{ isZh ? '上一篇' : 'Previous' }}</small><strong>{{ previous.title }}</strong></span>
          </RouterLink>
          <span v-else class="oh-doc-page-spacer" aria-hidden="true" />
          <RouterLink v-if="next" class="oh-doc-page-card oh-doc-next" :to="`/docs/${next.id}`">
            <span><small>{{ isZh ? '下一篇' : 'Next' }}</small><strong>{{ next.title }}</strong></span>
            <ArrowRight :size="15" />
          </RouterLink>
        </nav>
      </article>
      <article v-else class="oh-doc-article"><h1>{{ isZh ? '没有找到这篇文档' : 'Document not found' }}</h1><p>{{ isZh ? '链接可能已变更，请从目录选择。' : 'Choose a page from the directory.' }}</p><RouterLink class="oh-site-button" to="/docs/quick-start">{{ isZh ? '快速开始' : 'Quick start' }}</RouterLink></article>
      <aside v-if="page" class="oh-doc-toc">
        <div class="oh-doc-toc-panel">
          <span class="oh-doc-toc-title"><List :size="16" />{{ isZh ? '本页目录' : 'On this page' }}</span>
          <div class="oh-doc-toc-list">
            <a v-for="section in page.sections" :key="section.id" :aria-current="sectionId === section.id ? 'location' : undefined" :href="`#${section.id}`">{{ section.title }}</a>
          </div>
        </div>
        <div class="oh-doc-toc-card">
          <p>{{ isZh ? '准备好开始调用了吗？' : 'Ready to start building?' }}</p>
          <RouterLink to="/keys" class="oh-doc-toc-cta">{{ isZh ? '创建 API 密钥' : 'Create API Key' }} <ArrowUpRight :size="13" /></RouterLink>
          <RouterLink to="/catalog" class="oh-doc-toc-sub">{{ isZh ? '浏览模型广场与倍率 →' : 'Explore models & rates →' }}</RouterLink>
        </div>
      </aside>
    </div>
  </PublicSiteLayout>
</template>
