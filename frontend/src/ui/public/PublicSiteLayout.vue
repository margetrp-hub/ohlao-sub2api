<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { getActivePinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { ArrowRight, ArrowUpRight, Menu, X } from '@lucide/vue'
import PearlAppearance from '@/ui/pearl/components/PearlAppearance.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import PaperGrid from './PaperGrid.vue'
import { usePublicSite } from './siteConfig'
import './public-site.css'
defineProps<{ label?: string }>()
const { locale } = useI18n()
const route = useRoute()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const activePinia = getActivePinia()
const appStore = activePinia ? useAppStore() : null
const { config, name, logo } = usePublicSite()
const auth = useAuthStore()
const menu = ref(false)

interface InjectedSubsiteShellConfig {
  is_subsite?: boolean
  contact_info?: string
  subsite_footer_text?: string
  subsite_home_theme?: string
}

function readInjectedConfig(): InjectedSubsiteShellConfig {
  if (typeof window === 'undefined') return {}
  return ((window as { __APP_CONFIG__?: InjectedSubsiteShellConfig }).__APP_CONFIG__) || {}
}

const isSubsite = computed(() => Boolean(appStore?.isSubsite ?? readInjectedConfig().is_subsite))
const subsiteHomeTheme = computed<'flagship' | 'classic' | 'terminal' | 'editorial'>(() => {
  const raw = appStore?.subsiteHomeTheme || readInjectedConfig().subsite_home_theme
  if (raw === 'classic' || raw === 'terminal' || raw === 'editorial') return raw
  return 'flagship'
})
const contactInfo = computed(() => appStore?.contactInfo || readInjectedConfig().contact_info || '')
const subsiteFooterText = computed(
  () =>
    appStore?.subsiteFooterText ||
    readInjectedConfig().subsite_footer_text ||
    `© ${new Date().getFullYear()} ${name.value}`,
)
const consoleHref = computed(() =>
  auth.isAuthenticated ? (auth.isAdmin ? '/admin/dashboard' : '/dashboard') : '/login',
)
const isModelsRoute = computed(() => route.path === '/catalog' || route.path === '/model-plaza')
const isAssistantDocsRoute = computed(() => route.path === '/docs' && route.query.page === 'ohlao-assistant')
const isAgentDocsRoute = computed(() => route.path === '/docs' && route.query.page === 'agent-setup')
const isGeneralDocsRoute = computed(
  () => route.path === '/docs' && route.query.page !== 'agent-setup' && route.query.page !== 'ohlao-assistant',
)

const isMainNavActive = (href: string) => {
  if (href === '/catalog') return isModelsRoute.value
  if (href === '/docs') return isGeneralDocsRoute.value
  if (href === '/docs?page=ohlao-assistant') return isAssistantDocsRoute.value
  if (href === '/docs?page=agent-setup') return isAgentDocsRoute.value
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return route.path.replace(/\/+$/, '') === clean
}

onMounted(() => {
  if (isSubsite.value && appStore && !appStore.publicSettingsLoaded) {
    void appStore.fetchPublicSettings().catch(() => {})
  }
  if (!isSubsite.value && typeof document !== 'undefined') {
    const id = 'ohlao-editorial-fonts'
    if (!document.getElementById(id)) {
      const link = document.createElement('link')
      link.id = id
      link.rel = 'stylesheet'
      link.href = '/ohlao-home-assets/fonts-local-v3.css'
      document.head.appendChild(link)
    }
  }
})

const internal = (href: string) => href.startsWith('/') && !href.startsWith('//')
const standaloneEntries = new Set(['/', '/home', '/image', '/video'])
const isStandaloneEntry = (href: string) => {
  if (!internal(href)) return false
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return standaloneEntries.has(clean)
}
</script>
<template>
  <!-- Unified Subsite Public Shell: inherits stationmaster's home theme & AI-Design-System palette -->
  <div
    v-if="isSubsite"
    class="oh-site pearl-ui is-subsite-shell"
    :data-home-theme="subsiteHomeTheme"
    :data-template="subsiteHomeTheme === 'editorial' ? 'editorial' : 'minimal'"
  >
    <PaperGrid :interactive="subsiteHomeTheme === 'editorial'" :brand="name" />
    <div v-if="subsiteHomeTheme === 'flagship'" class="oh-subsite-ambient" aria-hidden="true" />
    <div class="oh-site-shell">
      <header class="oh-sub-header">
        <a href="/" class="oh-sub-brand" @click="menu = false">
          <img v-if="logo" :src="logo" alt="" width="30" height="30" class="oh-sub-brand-logo" />
          <span v-else class="oh-sub-brand-mark" aria-hidden="true">{{ name.slice(0, 1).toUpperCase() }}</span>
          <span class="oh-sub-brand-name">{{ name }}</span>
          <span class="oh-sub-brand-tag">API Gateway</span>
        </a>

        <nav class="oh-sub-nav" :class="{ 'is-open': menu }" :aria-label="isZh ? '站点导航' : 'Site navigation'">
          <a href="/" class="oh-sub-nav-link" @click="menu = false">{{ isZh ? '首页' : 'Home' }}</a>
          <RouterLink
            to="/catalog"
            class="oh-sub-nav-link"
            :class="{ 'is-active': isModelsRoute }"
            @click="menu = false"
          >
            {{ isZh ? '模型广场' : 'Models' }}
          </RouterLink>
          <RouterLink
            to="/docs"
            class="oh-sub-nav-link"
            :class="{ 'is-active': isGeneralDocsRoute }"
            @click="menu = false"
          >
            {{ isZh ? '开发文档' : 'Docs' }}
          </RouterLink>
          <RouterLink
            :to="{ path: '/docs', query: { page: 'agent-setup' } }"
            class="oh-sub-nav-link"
            :class="{ 'is-active': isAgentDocsRoute }"
            @click="menu = false"
          >
            {{ isZh ? 'Agent 配置' : 'Agent Setup' }}
          </RouterLink>
          <a
            v-if="contactInfo && contactInfo.startsWith('http')"
            :href="contactInfo"
            target="_blank"
            rel="noopener noreferrer"
            class="oh-sub-nav-link"
            @click="menu = false"
          >
            {{ isZh ? '联系支持' : 'Support' }}
            <ArrowUpRight :size="13" />
          </a>
          <div class="oh-site-mobile-prefs"><LocaleSwitcher /><PearlAppearance /></div>
        </nav>

        <div class="oh-sub-actions">
          <div class="oh-site-preferences"><LocaleSwitcher /><PearlAppearance compact /></div>
          <RouterLink class="oh-sub-btn oh-sub-btn-ghost" :to="consoleHref">
            {{ auth.isAuthenticated ? (isZh ? '控制台' : 'Console') : (isZh ? '登录' : 'Sign in') }}
          </RouterLink>
          <RouterLink v-if="!auth.isAuthenticated" class="oh-sub-btn oh-sub-btn-primary" to="/register">
            {{ isZh ? '免费注册' : 'Get Started' }}
            <ArrowRight :size="14" />
          </RouterLink>
          <button
            type="button"
            class="oh-sub-menu-btn"
            :aria-expanded="menu"
            :aria-label="isZh ? '展开站点导航' : 'Toggle navigation'"
            @click="menu = !menu"
          >
            <X v-if="menu" :size="18" />
            <Menu v-else :size="18" />
          </button>
        </div>
      </header>

      <main class="oh-site-main"><slot /></main>

      <footer class="oh-sub-footer">
        <div class="oh-sub-footer-brand">
          <strong>{{ name }}</strong>
          <span>{{ subsiteFooterText }}{{ contactInfo && !contactInfo.startsWith('http') ? ` · ${contactInfo}` : '' }}</span>
        </div>
        <div class="oh-sub-footer-links">
          <a href="/">{{ isZh ? '首页' : 'Home' }}</a>
          <RouterLink to="/catalog">{{ isZh ? '模型广场' : 'Models' }}</RouterLink>
          <RouterLink to="/docs">{{ isZh ? '开发文档' : 'Docs' }}</RouterLink>
          <RouterLink :to="{ path: '/docs', query: { page: 'agent-setup' } }">{{ isZh ? 'Agent 配置' : 'Agent Setup' }}</RouterLink>
          <RouterLink :to="consoleHref">{{ auth.isAuthenticated ? (isZh ? '控制台' : 'Console') : (isZh ? '登录' : 'Sign in') }}</RouterLink>
        </div>
      </footer>
    </div>
  </div>

  <!-- Main Site Quiet-Luxury Editorial Public Shell (unified with /, /image/, /video/) -->
  <div v-else class="oh-site pearl-ui oh-site-main-ql" :data-template="config.template">
    <PaperGrid :interactive="config.background.interactive" :brand="name" />
    <header class="oh-site-header">
      <div class="oh-site-brand-group">
        <a href="/" class="oh-site-brand" @click="menu = false">
          <img v-if="logo" :src="logo" alt="" width="24" height="24" />
          <span>{{ name === 'Sub2API' ? 'OHLAO' : name }}</span>
          <b class="oh-site-dot">.</b>
        </a>
        <span class="oh-site-brand-sep" aria-hidden="true" />
        <span class="oh-site-route">{{ label || 'MULTI-PROTOCOL GATEWAY' }}</span>
      </div>
      <nav class="oh-site-nav" :class="{ 'is-open': menu }" :aria-label="isZh ? '官网导航' : 'Site navigation'">
        <template v-for="link in config.navigation" :key="link.href">
          <a
            v-if="isStandaloneEntry(link.href)"
            :href="link.href"
            :class="{ 'is-active': isMainNavActive(link.href) }"
            @click="menu = false"
          >
            {{ link.label }}
          </a>
          <RouterLink
            v-else-if="internal(link.href)"
            :to="link.href"
            :class="{ 'is-active': isMainNavActive(link.href) }"
            @click="menu = false"
          >
            {{ link.label }}
          </RouterLink>
          <a v-else :href="link.href" rel="noopener noreferrer">
            {{ link.label }}<ArrowUpRight :size="12" />
          </a>
        </template>
        <div class="oh-site-mobile-prefs"><LocaleSwitcher /><PearlAppearance /></div>
      </nav>
      <div class="oh-site-header-actions">
        <div class="oh-site-preferences"><LocaleSwitcher /><PearlAppearance compact /></div>
        <RouterLink class="oh-site-console oh-site-console-ghost" :to="consoleHref">
          {{ auth.isAuthenticated ? (isZh ? '控制台' : 'Console') : (isZh ? '登录' : 'Sign in') }}
        </RouterLink>
        <RouterLink v-if="!auth.isAuthenticated" class="oh-site-console-primary" to="/register">
          {{ isZh ? '开始使用' : 'Get Started' }}
        </RouterLink>
        <button
          class="oh-site-menu"
          :aria-expanded="menu"
          :aria-label="isZh ? '展开官网导航' : 'Toggle navigation'"
          @click="menu = !menu"
        >
          <X v-if="menu" :size="18" />
          <Menu v-else :size="18" />
        </button>
      </div>
    </header>
    <div class="oh-site-shell">
      <main class="oh-site-main"><slot /></main>
      <footer class="oh-site-footer">
        <a href="/">{{ name === 'Sub2API' ? 'OHLAO' : name }} · {{ new Date().getFullYear() }}</a>
        <span>{{ config.footer }}</span>
        <div class="oh-site-footer-links">
          <a href="/">{{ isZh ? '首页' : 'Home' }}</a>
          <RouterLink to="/catalog">{{ isZh ? '模型广场' : 'Models' }}</RouterLink>
          <RouterLink to="/docs">{{ isZh ? '开发文档' : 'Docs' }}</RouterLink>
          <a href="/image/">{{ isZh ? 'AI 生图' : 'Image' }}</a>
          <a href="/video/">{{ isZh ? 'AI 视频' : 'Video' }}</a>
        </div>
      </footer>
    </div>
  </div>
</template>
