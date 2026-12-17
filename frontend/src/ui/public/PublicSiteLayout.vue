<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { getActivePinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { ArrowRight, ArrowUpRight, Menu, Monitor, Moon, Sun, X } from '@lucide/vue'
import { setLocale } from '@/i18n'
import { setPearlDark } from '@/ui/pearl/appearance'
import PearlAppearance from '@/ui/pearl/components/PearlAppearance.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import PaperGrid from './PaperGrid.vue'
import { usePublicSite } from './siteConfig'
import { PUBLIC_SITE_SHELL_PROVIDED } from './publicShellContext'
import './public-site.css'
defineProps<{ label?: string }>()
const insidePublicShell = inject(PUBLIC_SITE_SHELL_PROVIDED, false)
if (!insidePublicShell) {
  provide(PUBLIC_SITE_SHELL_PROVIDED, true)
}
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

type MainThemePreference = 'light' | 'dark' | 'system'
const readMainThemePreference = (): MainThemePreference => {
  if (typeof window === 'undefined') return 'system'
  try {
    const saved = window.localStorage.getItem('theme')
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}
const mainThemePref = ref<MainThemePreference>(readMainThemePreference())
const setMainTheme = (next: MainThemePreference) => {
  mainThemePref.value = next
  if (typeof window === 'undefined') return
  const prefersDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  const effectiveDark = next === 'dark' || (next === 'system' && prefersDark)
  setPearlDark(effectiveDark)
  try {
    if (next === 'system') {
      window.localStorage.removeItem('theme')
      window.localStorage.removeItem('ohlao:pearl:mode-custom')
    } else {
      window.localStorage.setItem('theme', next)
      window.localStorage.setItem('ohlao:pearl:mode-custom', '1')
    }
  } catch {
    /* ignore storage failures */
  }
  document.documentElement.dataset.themePreference = next
}
const setMainLanguage = async (next: 'zh' | 'en') => {
  try {
    window.localStorage.setItem('ohlao-language', next)
  } catch {
    /* ignore */
  }
  await setLocale(next)
}

const handleStorageSync = () => {
  mainThemePref.value = readMainThemePreference()
}

const normalizeInternalPath = (href: string) => {
  if (!href.startsWith('/') || href.startsWith('//')) return href
  const [rawPath, rest] = href.split(/(?=[?#])/)
  const cleanPath = rawPath.replace(/\/+$/, '') || '/'
  return rest ? `${cleanPath}${rest}` : cleanPath
}

const mainNavLabel = (link: { label: string; href: string }) => {
  if (isZh.value) return link.label
  const normalized = normalizeInternalPath(link.href)
  const enMap: Record<string, string> = {
    '/': 'Home',
    '/catalog': 'Models',
    '/image': 'Image',
    '/video': 'Video',
    '/docs?page=ohlao-assistant': 'Desktop App',
    '/docs?page=agent-setup': 'Agents',
    '/docs': 'Docs',
  }
  return enMap[normalized] || link.label
}

const isMainNavActive = (href: string) => {
  const normalized = normalizeInternalPath(href)
  if (normalized === '/') return route.path === '/'
  if (normalized === '/catalog') return isModelsRoute.value
  if (normalized === '/docs') return isGeneralDocsRoute.value
  if (normalized === '/docs?page=ohlao-assistant') return isAssistantDocsRoute.value
  if (normalized === '/docs?page=agent-setup') return isAgentDocsRoute.value
  const clean = normalized.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return route.path.replace(/\/+$/, '') === clean
}

watch(
  () => route.fullPath,
  () => {
    menu.value = false
  },
)

onMounted(() => {
  if (insidePublicShell) return
  if (isSubsite.value && appStore && !appStore.publicSettingsLoaded) {
    void appStore.fetchPublicSettings().catch(() => {})
  }
  if (!isSubsite.value && typeof document !== 'undefined') {
    mainThemePref.value = readMainThemePreference()
    window.addEventListener('storage', handleStorageSync)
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

onUnmounted(() => {
  if (insidePublicShell) return
  if (typeof window !== 'undefined') {
    window.removeEventListener('storage', handleStorageSync)
  }
})

const internal = (href: string) => href.startsWith('/') && !href.startsWith('//')
const standaloneEntries = new Set(['/', '/home'])
const isStandaloneEntry = (href: string) => {
  if (!internal(href)) return false
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return standaloneEntries.has(clean)
}
const PRIMARY_SITE_ORIGIN = 'https://ohlaoai.com'
const isLegacyMainHost = () => {
  if (isSubsite.value || typeof window === 'undefined') return false
  const h = window.location.hostname.toLowerCase()
  return h === 'ohlao.cfd' || h === 'www.ohlao.cfd'
}
const mainHref = (href: string) =>
  isLegacyMainHost() && href.startsWith('/') ? `${PRIMARY_SITE_ORIGIN}${href}` : href
const shouldUseFullReload = (href: string) => isStandaloneEntry(href) || isLegacyMainHost()
</script>
<template>
  <!-- Transparent single-root pass-through when already inside PearlRouteOutlet's persistent public shell -->
  <div v-if="insidePublicShell" class="oh-site-passthrough"><slot /></div>

  <!-- Unified Subsite Public Shell: inherits stationmaster's home theme & AI-Design-System palette -->
  <div
    v-else-if="isSubsite"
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
          <div class="oh-site-mobile-prefs"><PearlAppearance /><LocaleSwitcher segmented /></div>
        </nav>

        <div class="oh-sub-actions">
          <div class="oh-site-preferences"><PearlAppearance compact /><LocaleSwitcher segmented /></div>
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
        <a :href="mainHref('/')" class="oh-site-brand" @click="menu = false">
          <span class="oh-site-brand-word">OH LAO AI<b class="oh-site-dot">.</b></span>
        </a>
        <span class="oh-site-brand-sep" aria-hidden="true" />
        <span class="oh-site-route">{{ label || 'MULTI-PROTOCOL GATEWAY' }}</span>
      </div>
      <nav class="oh-site-nav" :class="{ 'is-open': menu }" :aria-label="isZh ? '官网导航' : 'Site navigation'">
        <template v-for="link in config.navigation" :key="link.href">
          <a
            v-if="shouldUseFullReload(link.href)"
            :href="mainHref(link.href)"
            :class="{ 'is-active': isMainNavActive(link.href) }"
            @click="menu = false"
          >
            {{ mainNavLabel(link) }}
          </a>
          <RouterLink
            v-else-if="internal(link.href)"
            :to="normalizeInternalPath(link.href)"
            :class="{ 'is-active': isMainNavActive(link.href) }"
            @click="menu = false"
          >
            {{ mainNavLabel(link) }}
          </RouterLink>
          <a v-else :href="link.href" rel="noopener noreferrer">
            {{ mainNavLabel(link) }}<ArrowUpRight :size="12" />
          </a>
        </template>
        <div class="oh-site-mobile-prefs">
          <div class="ql-theme-switch" :aria-label="isZh ? '页面主题' : 'Page theme'">
            <button type="button" :class="{ 'is-active': mainThemePref === 'light' }" :aria-pressed="mainThemePref === 'light'" :title="isZh ? '亮色主题' : 'Light theme'" @click="setMainTheme('light')"><Sun :size="13" /></button>
            <button type="button" :class="{ 'is-active': mainThemePref === 'dark' }" :aria-pressed="mainThemePref === 'dark'" :title="isZh ? '暗色主题' : 'Dark theme'" @click="setMainTheme('dark')"><Moon :size="13" /></button>
            <button type="button" :class="{ 'is-active': mainThemePref === 'system' }" :aria-pressed="mainThemePref === 'system'" :title="isZh ? '跟随系统' : 'System theme'" @click="setMainTheme('system')"><Monitor :size="13" /></button>
          </div>
          <div class="ql-lang-switch" :aria-label="isZh ? '语言切换' : 'Language'">
            <button type="button" :class="{ 'is-active': isZh }" :aria-pressed="isZh" @click="setMainLanguage('zh')">中</button>
            <button type="button" :class="{ 'is-active': !isZh }" :aria-pressed="!isZh" @click="setMainLanguage('en')">EN</button>
          </div>
        </div>
      </nav>
      <div class="oh-site-header-actions">
        <div class="oh-site-preferences">
          <div class="ql-theme-switch" :aria-label="isZh ? '页面主题' : 'Page theme'">
            <button type="button" :class="{ 'is-active': mainThemePref === 'light' }" :aria-pressed="mainThemePref === 'light'" :title="isZh ? '亮色主题' : 'Light theme'" @click="setMainTheme('light')"><Sun :size="13" /></button>
            <button type="button" :class="{ 'is-active': mainThemePref === 'dark' }" :aria-pressed="mainThemePref === 'dark'" :title="isZh ? '暗色主题' : 'Dark theme'" @click="setMainTheme('dark')"><Moon :size="13" /></button>
            <button type="button" :class="{ 'is-active': mainThemePref === 'system' }" :aria-pressed="mainThemePref === 'system'" :title="isZh ? '跟随系统' : 'System theme'" @click="setMainTheme('system')"><Monitor :size="13" /></button>
          </div>
          <div class="ql-lang-switch" :aria-label="isZh ? '语言切换' : 'Language'">
            <button type="button" :class="{ 'is-active': isZh }" :aria-pressed="isZh" @click="setMainLanguage('zh')">中</button>
            <button type="button" :class="{ 'is-active': !isZh }" :aria-pressed="!isZh" @click="setMainLanguage('en')">EN</button>
          </div>
        </div>
        <RouterLink
          v-if="auth.isAuthenticated"
          class="oh-site-console oh-site-console-primary"
          :to="consoleHref"
        >
          <span>{{ isZh ? '控制台' : 'Console' }}</span>
          <ArrowUpRight :size="14" />
        </RouterLink>
        <template v-else>
          <RouterLink class="oh-site-console oh-site-console-ghost" :to="consoleHref">
            {{ isZh ? '登录' : 'Sign in' }}
          </RouterLink>
          <RouterLink class="oh-site-console-primary" to="/register">
            {{ isZh ? '开始使用' : 'Get Started' }}
          </RouterLink>
        </template>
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
        <a :href="mainHref('/')">OH LAO AI · {{ new Date().getFullYear() }}</a>
        <span>{{ config.footer }}</span>
        <div class="oh-site-footer-links">
          <a :href="mainHref('/')">{{ isZh ? '首页' : 'Home' }}</a>
          <a v-if="isLegacyMainHost()" :href="mainHref('/catalog')">{{ isZh ? '模型广场' : 'Models' }}</a>
          <RouterLink v-else to="/catalog">{{ isZh ? '模型广场' : 'Models' }}</RouterLink>
          <a v-if="isLegacyMainHost()" :href="mainHref('/image')">{{ isZh ? 'AI 生图' : 'Image' }}</a>
          <RouterLink v-else to="/image">{{ isZh ? 'AI 生图' : 'Image' }}</RouterLink>
          <a v-if="isLegacyMainHost()" :href="mainHref('/video')">{{ isZh ? 'AI 视频' : 'Video' }}</a>
          <RouterLink v-else to="/video">{{ isZh ? 'AI 视频' : 'Video' }}</RouterLink>
          <a v-if="isLegacyMainHost()" :href="mainHref('/docs?page=ohlao-assistant')">{{ isZh ? '桌面助手' : 'Desktop App' }}</a>
          <RouterLink v-else to="/docs?page=ohlao-assistant">{{ isZh ? '桌面助手' : 'Desktop App' }}</RouterLink>
          <a v-if="isLegacyMainHost()" :href="mainHref('/docs?page=agent-setup')">{{ isZh ? 'Agent 接入' : 'Agents' }}</a>
          <RouterLink v-else to="/docs?page=agent-setup">{{ isZh ? 'Agent 接入' : 'Agents' }}</RouterLink>
          <a v-if="isLegacyMainHost()" :href="mainHref('/docs')">{{ isZh ? '文档' : 'Docs' }}</a>
          <RouterLink v-else to="/docs">{{ isZh ? '文档' : 'Docs' }}</RouterLink>
          <a
            href="https://github.com/margetrp-hub/ohlao-sub2api"
            target="_blank"
            rel="noopener noreferrer"
            class="oh-site-github-icon"
            aria-label="OH LAO AI GitHub"
            title="GitHub · ohlao-sub2api"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
          </a>
        </div>
      </footer>
    </div>
  </div>
</template>
