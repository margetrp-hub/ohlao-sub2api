<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
defineOptions({ name: 'PublicDocs' })
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getActivePinia } from 'pinia'
import { Search, ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, Copy, Cpu, Download, Layers, Laptop, Smartphone, Terminal, Workflow, ShieldCheck, X } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import PublicSiteLayout from './PublicSiteLayout.vue'
import DocCodeBlock from './DocCodeBlock.vue'
import { usePublicSite } from './siteConfig'
import { buildDocs, docSearchText } from './docs'
import './docs.css'
const route = useRoute(), router = useRouter()
const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const activePinia = getActivePinia()
const appStore = activePinia ? useAppStore() : null
const injectedIsSubsite = typeof window !== 'undefined' && Boolean((window as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__?.is_subsite)
const isSubsite = computed(() => Boolean(appStore?.isSubsite ?? injectedIsSubsite))
const { apiBase } = usePublicSite()
const activeApiBase = computed(() => apiBase.value)
const copiedBase = ref(false)
async function copyActiveBase() {
  try {
    await navigator.clipboard?.writeText(`${activeApiBase.value}/v1`)
    copiedBase.value = true
    window.setTimeout(() => { copiedBase.value = false }, 1800)
  } catch { /* ignore */ }
}
const pages = computed(() => buildDocs(activeApiBase.value, { isSubsite: isSubsite.value }))
const query = ref(''), menuOpen = ref(false)
const requested = computed(() => typeof route.query.page === 'string' ? route.query.page : 'quick-start')
const page = computed(() => pages.value.find(p => p.id === requested.value))
const index = computed(() => pages.value.findIndex(p => p.id === page.value?.id))
const previous = computed(() => pages.value[index.value - 1]), next = computed(() => pages.value[index.value + 1])

type DocTabKey = 'all' | 'start' | 'desktop' | 'mobile' | 'agent' | 'workflow' | 'api' | 'account'
const DOC_TABS: Array<{ key: DocTabKey; zh: string; en: string; icon: any; ids?: string[] }> = [
  { key: 'all', zh: '全部文档', en: 'All Docs', icon: Layers },
  { key: 'start', zh: '快速上手', en: 'Quickstart', icon: BookOpen, ids: ['introduction', 'quick-start', 'authentication', 'models'] },
  { key: 'desktop', zh: '桌面端', en: 'Desktop', icon: Laptop, ids: ['ohlao-assistant', 'cherry-studio', 'chatbox', 'cursor', 'cline', 'roo-code', 'client-tools'] },
  { key: 'mobile', zh: '手机端', en: 'Mobile', icon: Smartphone, ids: ['mobile-clients', 'agent-setup'] },
  { key: 'agent', zh: 'Agent 与 CLI', en: 'Agents & CLI', icon: Terminal, ids: ['agent-setup', 'claude-code', 'codex', 'gemini-cli', 'opencode'] },
  { key: 'workflow', zh: '工作流与自托管', en: 'Workflows', icon: Workflow, ids: ['open-webui', 'dify', 'n8n', 'sdk-tools'] },
  { key: 'api', zh: 'API 与多模态', en: 'APIs & Media', icon: Cpu, ids: ['chat-completions', 'responses', 'messages', 'gemini', 'streaming', 'tools', 'vision', 'structured-output', 'embeddings', 'image-generation', 'video-generation', 'voice'] },
  { key: 'account', zh: '站内与排错', en: 'Account & Debug', icon: ShieldCheck, ids: ['concepts', 'account', 'api-keys', 'wallet', 'usage-records', 'membership', 'points-guide', 'affiliate-guide', 'errors'] },
]

function detectTabForPage(id: string): DocTabKey {
  const hit = DOC_TABS.find((t) => t.key !== 'all' && t.ids?.includes(id))
  return hit ? hit.key : 'all'
}

const activeTab = ref<DocTabKey>(
  typeof route.query.page === 'string' ? detectTabForPage(route.query.page) : 'all',
)

const tabCount = (tab: (typeof DOC_TABS)[number]) => {
  if (tab.key === 'all') return pages.value.length
  const set = new Set(tab.ids || [])
  return pages.value.filter((p) => set.has(p.id)).length
}

function selectTab(tabKey: DocTabKey) {
  activeTab.value = tabKey
  query.value = ''
  if (tabKey === 'all') return
  const tab = DOC_TABS.find((t) => t.key === tabKey)
  const allowed = new Set(tab?.ids || [])
  const candidates = pages.value.filter((p) => allowed.has(p.id))
  if (candidates.length && !allowed.has(requested.value)) {
    void router.push({ path: '/docs', query: { page: candidates[0].id } })
  }
}

const groups = computed(() => {
  const term = query.value.trim().toLowerCase()
  const activeSpec = DOC_TABS.find((t) => t.key === activeTab.value)
  const allowed = !term && activeSpec && activeSpec.key !== 'all' ? new Set(activeSpec.ids || []) : null
  const found = pages.value.filter(
    (p) => (!allowed || allowed.has(p.id)) && (!term || docSearchText(p).includes(term)),
  )
  return [...new Set(found.map(p => p.category))].map(category => ({ category, pages: found.filter(p => p.category === category) }))
})
watch(requested, async (nextId) => {
  if (route.path !== '/docs') return
  menuOpen.value = false
  if (activeTab.value !== 'all') {
    const cur = DOC_TABS.find((t) => t.key === activeTab.value)
    if (cur?.ids && !cur.ids.includes(nextId)) {
      activeTab.value = detectTabForPage(nextId)
    }
  }
  await nextTick()
  document.querySelector('.oh-doc-article')?.scrollIntoView({ block: 'start' })
})
function jump(id: string) { void router.push({ path: '/docs', query: { page: id } }) }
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
    <!-- Top Clickable Category Button Bar (Desktop / Mobile / Agent / API / Quickstart...) -->
    <div class="oh-doc-catbar" role="tablist" :aria-label="isZh ? '文档分类筛选' : 'Documentation categories'">
      <button
        v-for="tab in DOC_TABS"
        :key="tab.key"
        type="button"
        role="tab"
        class="oh-doc-cat-btn"
        :class="{ 'is-active': activeTab === tab.key }"
        :aria-selected="activeTab === tab.key"
        @click="selectTab(tab.key)"
      >
        <component :is="tab.icon" :size="14" />
        <span>{{ isZh ? tab.zh : tab.en }}</span>
        <small>{{ tabCount(tab) }}</small>
      </button>
    </div>

    <div class="oh-doc-mobile"><button :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">{{ menuOpen ? (isZh ? '收起文档目录' : 'Hide menu') : (isZh ? '文档目录' : 'Contents') }}</button><select :aria-label="isZh ? '选择文档' : 'Select doc'" :value="requested" @change="jump(($event.target as HTMLSelectElement).value)"><option v-for="p in pages" :key="p.id" :value="p.id">{{ p.title }}</option></select></div>
    <div class="oh-doc-layout">
      <div class="oh-doc-rail">
        <aside class="oh-doc-sidebar" :class="{ 'is-open': menuOpen }">
          <label class="oh-doc-search">
            <Search :size="14" />
            <input v-model="query" :aria-label="isZh ? '搜索文档' : 'Search docs'" :placeholder="isZh ? '搜索文档主题、参数或客户端…' : 'Search docs, clients…'" type="search" />
            <button v-if="query" type="button" class="oh-doc-search-clear" :aria-label="isZh ? '清空搜索' : 'Clear search'" @click="query = ''"><X :size="13" /></button>
          </label>
          <nav :aria-label="isZh ? '文档目录' : 'Documentation'">
            <section v-for="group in groups" :key="group.category">
              <h2>{{ group.category }}</h2>
              <RouterLink v-for="p in group.pages" :key="p.id" :to="{ path: '/docs', query: { page: p.id } }" :aria-current="requested === p.id ? 'page' : undefined">{{ p.title }}</RouterLink>
            </section>
            <p v-if="!groups.length" class="oh-doc-no-results">{{ isZh ? '没有匹配的文档。' : 'No matching docs.' }}<button type="button" @click="query = ''">{{ isZh ? '清除搜索' : 'Clear' }}</button></p>
          </nav>
        </aside>
        <aside v-if="page" class="oh-doc-toc">
          <div class="oh-doc-toc-panel">
            <span class="oh-doc-toc-title">{{ isZh ? '本页内容' : 'On this page' }}</span>
            <div class="oh-doc-toc-list">
              <a v-for="section in page.sections" :key="section.id" :href="`#${section.id}`">{{ section.title }}</a>
            </div>
          </div>
          <div class="oh-doc-toc-card">
            <p>{{ isZh ? '准备好开始调用了吗？' : 'Ready to start building?' }}</p>
            <RouterLink to="/keys" class="oh-doc-toc-cta">{{ isZh ? '创建 API 密钥' : 'Create API Key' }} <ArrowUpRight :size="13" /></RouterLink>
            <RouterLink to="/catalog" class="oh-doc-toc-sub">{{ isZh ? '浏览模型广场与倍率 →' : 'Explore models & rates →' }}</RouterLink>
          </div>
        </aside>
      </div>
      <article v-if="page" class="oh-doc-article">
        <header class="oh-doc-heading">
          <div class="oh-doc-meta-row">
            <p class="oh-site-eyebrow">{{ isZh ? '文档' : 'DOCS' }} <span>/</span> {{ page.category }}</p>
            <span class="oh-doc-meta-pill">DOC {{ String(index + 1).padStart(2, '0') }} / {{ String(pages.length).padStart(2, '0') }} · {{ page.sections.length }} {{ isZh ? '节' : 'SECTIONS' }}</span>
          </div>
          <h1>{{ page.title }}</h1>
          <p class="oh-doc-lead">{{ page.description }}</p>
          <div class="oh-doc-base">
            <div class="oh-doc-base-endpoint">
              <span class="oh-doc-base-label"><i aria-hidden="true" />API BASE</span>
              <code>{{ activeApiBase }}/v1</code>
            </div>
            <div class="oh-doc-base-actions">
              <button type="button" class="oh-doc-base-copy" @click="copyActiveBase">
                <Check v-if="copiedBase" :size="13" />
                <Copy v-else :size="13" />
                <span>{{ copiedBase ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制地址' : 'Copy') }}</span>
              </button>
              <RouterLink to="/keys" class="oh-doc-base-key">
                <span>{{ isZh ? '获取密钥' : 'API Keys' }}</span>
                <ArrowUpRight :size="12" />
              </RouterLink>
            </div>
          </div>
          <p v-if="!isZh" class="oh-doc-locale-note">Note: Detailed guide content is currently maintained in Chinese; endpoint URLs and code examples above work universally.</p>
        </header>
        <section v-for="section in page.sections" :id="section.id" :key="section.id" class="oh-doc-section">
          <h2><a :href="`#${section.id}`">{{ section.title }}<span class="oh-doc-anchor" aria-hidden="true">#</span></a></h2>
          <p v-for="paragraph in section.text" :key="paragraph">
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
          <div v-if="section.table" class="oh-doc-table-wrap" role="region" :aria-label="section.title" tabindex="0"><table><caption class="sr-only">{{ section.title }}</caption><thead><tr><th v-for="heading in section.table.headers" :key="heading" scope="col">{{ heading }}</th></tr></thead><tbody><tr v-for="(row, rowIndex) in section.table.rows" :key="rowIndex"><td v-for="(cell, cellIndex) in row" :key="cellIndex"><template v-for="(seg, sIdx) in splitInlineCode(cell)" :key="sIdx"><code v-if="seg.code" class="oh-doc-inline-code">{{ seg.text }}</code><template v-else>{{ seg.text }}</template></template></td></tr></tbody></table></div>
          <DocCodeBlock v-if="section.code" :examples="section.code" />
          <div v-if="section.downloads?.length" class="oh-doc-downloads">
            <a v-for="(dl, dlIndex) in section.downloads" :key="dl.href" class="oh-doc-download-btn" :class="{ 'is-primary': dlIndex === 0 }" :href="dl.href" :download="dl.filename || undefined">
              <Download :size="15" />
              <span class="oh-doc-download-text"><strong>{{ dl.label }}</strong><small v-if="dl.meta">{{ dl.meta }}</small></span>
            </a>
          </div>
          <div v-if="section.links" class="oh-doc-links"><RouterLink v-for="link in section.links" :key="link.to" :to="link.to">{{ link.label }}<ArrowRight :size="14" /></RouterLink></div>
          <div v-if="section.resources" class="oh-doc-resources"><a v-for="resource in section.resources" :key="resource.href" :href="resource.href" target="_blank" rel="noopener noreferrer">{{ resource.label }} ↗</a></div>
        </section>
        <nav class="oh-doc-pagination" :aria-label="isZh ? '文档翻页' : 'Doc pagination'">
          <RouterLink v-if="previous" class="oh-doc-page-card" :to="{ path:'/docs', query:{page:previous.id} }">
            <ArrowLeft :size="15" />
            <span><small>{{ isZh ? '上一篇' : 'Previous' }}</small><strong>{{ previous.title }}</strong></span>
          </RouterLink>
          <span v-else class="oh-doc-page-spacer" aria-hidden="true" />
          <RouterLink v-if="next" class="oh-doc-page-card oh-doc-next" :to="{ path:'/docs', query:{page:next.id} }">
            <span><small>{{ isZh ? '下一篇' : 'Next' }}</small><strong>{{ next.title }}</strong></span>
            <ArrowRight :size="15" />
          </RouterLink>
        </nav>
      </article>
      <article v-else class="oh-doc-article"><h1>{{ isZh ? '没有找到这篇文档' : 'Document not found' }}</h1><p>{{ isZh ? '链接可能已变更，请从目录选择。' : 'Choose a page from the directory.' }}</p><RouterLink class="oh-site-button" to="/docs?page=quick-start">{{ isZh ? '快速开始' : 'Quick start' }}</RouterLink></article>
    </div>
  </PublicSiteLayout>
</template>
