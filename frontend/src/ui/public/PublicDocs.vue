<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { getActivePinia } from 'pinia'
import { Search, ArrowLeft, ArrowRight, Check, Copy, Download } from '@lucide/vue'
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
const groups = computed(() => {
  const term = query.value.trim().toLowerCase()
  const found = pages.value.filter(p => !term || docSearchText(p).includes(term))
  return [...new Set(found.map(p => p.category))].map(category => ({ category, pages: found.filter(p => p.category === category) }))
})
watch(requested, async () => { menuOpen.value = false; await nextTick(); document.querySelector('.oh-doc-article')?.scrollIntoView({ block: 'start' }) })
function jump(id: string) { void router.push({ path: '/docs', query: { page: id } }) }
</script>
<template>
  <PublicSiteLayout label="DOCS / 03">
    <div class="oh-doc-mobile"><button :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">{{ menuOpen ? (isZh ? '收起文档目录' : 'Hide menu') : (isZh ? '文档目录' : 'Contents') }}</button><select :aria-label="isZh ? '选择文档' : 'Select doc'" :value="requested" @change="jump(($event.target as HTMLSelectElement).value)"><option v-for="p in pages" :key="p.id" :value="p.id">{{ p.title }}</option></select></div>
    <div class="oh-doc-layout">
      <aside class="oh-doc-sidebar" :class="{ 'is-open': menuOpen }"><label class="oh-doc-search"><Search :size="15" /><input v-model="query" :aria-label="isZh ? '搜索文档' : 'Search docs'" :placeholder="isZh ? '搜索文档' : 'Search docs'" type="search" /></label><nav :aria-label="isZh ? '文档目录' : 'Documentation'"><section v-for="group in groups" :key="group.category"><h2>{{ group.category }}</h2><RouterLink v-for="p in group.pages" :key="p.id" :to="{ path: '/docs', query: { page: p.id } }" :aria-current="requested === p.id ? 'page' : undefined">{{ p.title }}</RouterLink></section><p v-if="!groups.length" class="oh-doc-no-results">{{ isZh ? '没有匹配的文档。' : 'No matching docs.' }}<button @click="query = ''">{{ isZh ? '清除搜索' : 'Clear' }}</button></p></nav></aside>
      <article v-if="page" class="oh-doc-article"><header class="oh-doc-heading"><p class="oh-site-eyebrow">{{ page.category }}</p><h1>{{ page.title }}</h1><p>{{ page.description }}</p>
        <div class="oh-doc-base">
          <div class="oh-doc-base-top">
            <span>API BASE</span>
            <button type="button" class="oh-doc-base-copy" @click="copyActiveBase">
              <Check v-if="copiedBase" :size="13" />
              <Copy v-else :size="13" />
              <span>{{ copiedBase ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制' : 'Copy') }}</span>
            </button>
          </div>
          <code>{{ activeApiBase }}/v1</code>
        </div>
        <p v-if="!isZh" class="oh-doc-locale-note">Note: Detailed guide content is currently maintained in Chinese; endpoint URLs and code examples above work universally.</p>
      </header>
        <section v-for="section in page.sections" :id="section.id" :key="section.id" class="oh-doc-section">
          <h2><a :href="`#${section.id}`">{{ section.title }}</a></h2>
          <p v-for="paragraph in section.text" :key="paragraph">{{ paragraph }}</p>
          <ol v-if="section.steps" class="oh-doc-steps"><li v-for="step in section.steps" :key="step">{{ step }}</li></ol>
          <div v-if="section.table" class="oh-doc-table-wrap" role="region" :aria-label="section.title" tabindex="0"><table><caption class="sr-only">{{ section.title }}</caption><thead><tr><th v-for="heading in section.table.headers" :key="heading" scope="col">{{ heading }}</th></tr></thead><tbody><tr v-for="(row, rowIndex) in section.table.rows" :key="rowIndex"><td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td></tr></tbody></table></div>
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
        <nav class="oh-doc-pagination" :aria-label="isZh ? '文档翻页' : 'Doc pagination'"><RouterLink v-if="previous" :to="{ path:'/docs', query:{page:previous.id} }"><ArrowLeft :size="16" /><span><small>{{ isZh ? '上一篇' : 'Previous' }}</small>{{ previous.title }}</span></RouterLink><RouterLink v-if="next" class="oh-doc-next" :to="{ path:'/docs', query:{page:next.id} }"><span><small>{{ isZh ? '下一篇' : 'Next' }}</small>{{ next.title }}</span><ArrowRight :size="16" /></RouterLink></nav>
      </article>
      <article v-else class="oh-doc-article"><h1>{{ isZh ? '没有找到这篇文档' : 'Document not found' }}</h1><p>{{ isZh ? '链接可能已变更，请从目录选择。' : 'Choose a page from the directory.' }}</p><RouterLink class="oh-site-button" to="/docs?page=quick-start">{{ isZh ? '快速开始' : 'Quick start' }}</RouterLink></article>
      <aside v-if="page" class="oh-doc-toc"><span>{{ isZh ? '本页内容' : 'On this page' }}</span><a v-for="section in page.sections" :key="section.id" :href="`#${section.id}`">{{ section.title }}</a><RouterLink to="/keys">{{ isZh ? '创建 API 密钥（需登录）↗' : 'Create API Key (Sign in) ↗' }}</RouterLink></aside>
    </div>
  </PublicSiteLayout>
</template>
