<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getActivePinia } from 'pinia'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import PaperGrid from './PaperGrid.vue'
import './public-site.css'

type SubsiteHomeTheme = 'flagship' | 'classic' | 'custom'

interface InjectedPublicConfig {
  is_subsite?: boolean
  site_name?: string
  site_subtitle?: string
  site_logo?: string
  contact_info?: string
  subsite_footer_text?: string
  subsite_home_theme?: SubsiteHomeTheme
  subsite_home_custom_url?: string
}

function readInjectedPublicConfig(): InjectedPublicConfig {
  if (typeof window === 'undefined') return {}
  return ((window as { __APP_CONFIG__?: InjectedPublicConfig }).__APP_CONFIG__) || {}
}

const activePinia = getActivePinia()
const appStore = activePinia ? useAppStore() : null
const authStore = activePinia ? useAuthStore() : null

const isSubsite = computed(() => Boolean(appStore?.isSubsite ?? readInjectedPublicConfig().is_subsite))
const brandName = computed(() => appStore?.siteName || readInjectedPublicConfig().site_name || 'AI API Gateway')
const brandSubtitle = computed(
  () =>
    appStore?.cachedPublicSettings?.site_subtitle ||
    readInjectedPublicConfig().site_subtitle ||
    '统一接入主流大模型 API，高可用路由分发与实时用量计费控制台',
)
const brandLogo = computed(() => appStore?.siteLogo || readInjectedPublicConfig().site_logo || '')
const contactInfo = computed(() => appStore?.contactInfo || readInjectedPublicConfig().contact_info || '')
const footerText = computed(
  () =>
    appStore?.subsiteFooterText ||
    readInjectedPublicConfig().subsite_footer_text ||
    `© ${new Date().getFullYear()} ${brandName.value}`,
)
const homeTheme = computed<SubsiteHomeTheme>(() => {
  const raw = appStore?.subsiteHomeTheme || readInjectedPublicConfig().subsite_home_theme
  if (raw === 'classic' || raw === 'custom') return raw
  return 'flagship'
})
const safeCustomUrl = computed(() => {
  const raw = (appStore?.subsiteHomeCustomURL || readInjectedPublicConfig().subsite_home_custom_url || '').trim()
  if (!raw || typeof window === 'undefined') return ''
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:') return ''
    if (parsed.hostname.toLowerCase() === window.location.hostname.toLowerCase()) return ''
    return parsed.toString()
  } catch {
    return ''
  }
})
const currentOrigin = computed(() => {
  if (typeof window === 'undefined') return 'https://api.example.com'
  return window.location.origin
})
const isAuthenticated = computed(() => Boolean(authStore?.isAuthenticated))
const isDark = ref(typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark')

function toggleSiteTheme(): void {
  if (typeof document === 'undefined') return
  const nextDark = !isDark.value
  isDark.value = nextDark
  document.documentElement.dataset.theme = nextDark ? 'dark' : 'light'
  document.documentElement.classList.toggle('dark', nextDark)
  try {
    localStorage.setItem('theme', nextDark ? 'dark' : 'light')
  } catch {
    // ignore storage errors
  }
}

// Returning from the console starts the original homepage entry on the same origin.
onMounted(() => {
  if (isSubsite.value) {
    if (homeTheme.value === 'custom' && safeCustomUrl.value) {
      window.location.replace(safeCustomUrl.value)
    }
    return
  }
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/' || path === '/home') {
    window.location.reload()
  } else {
    window.location.replace('/')
  }
})
</script>
<template>
  <template v-if="isSubsite">
    <!-- Mode 3: Custom External Homepage Redirect Fallback -->
    <div v-if="homeTheme === 'custom'" class="oh-site pearl-ui" data-template="minimal">
      <PaperGrid :interactive="false" :brand="brandName" />
      <div class="oh-site-shell">
        <header class="oh-site-header">
          <a href="/" class="oh-site-brand">
            <img v-if="brandLogo" :src="brandLogo" alt="" width="28" height="28" />
            <span>{{ brandName }}<b>✦</b></span>
          </a>
          <nav class="oh-site-nav">
            <a href="/docs">开发文档</a>
          </nav>
          <a class="oh-site-console" :href="isAuthenticated ? '/dashboard' : '/login'">
            {{ isAuthenticated ? '控制台' : '登录' }}
          </a>
        </header>
        <main class="oh-site-main">
          <section class="oh-home-hero without-media">
            <div class="oh-home-copy">
              <span class="oh-site-eyebrow">{{ brandName }} · REDIRECT</span>
              <h1>正在前往<em>独立官网</em></h1>
              <p class="oh-home-description">
                {{
                  safeCustomUrl
                    ? '若浏览器未自动跳转，请点击下方按钮前往站点外部官网，或直接进入 API 控制台。'
                    : '当前自定义跳转地址无效或指向本站域名，已为您安全回退至控制台入口。'
                }}
              </p>
              <div class="oh-site-actions">
                <a
                  v-if="safeCustomUrl"
                  class="oh-site-button"
                  :href="safeCustomUrl"
                  rel="noopener noreferrer"
                >
                  立即前往官网
                </a>
                <a class="oh-site-button secondary" :href="isAuthenticated ? '/dashboard' : '/login'">
                  {{ isAuthenticated ? '进入控制台' : '登录控制台' }}
                </a>
              </div>
            </div>
          </section>
        </main>
        <footer class="oh-site-footer">
          <a href="/">{{ brandName }} / {{ new Date().getFullYear() }}</a>
          <span>{{ footerText }}</span>
          <a href="/docs">开发文档</a>
        </footer>
      </div>
    </div>

    <!-- Mode 1 (flagship -> editorial Neo-Brutalist Craft + PaperGrid) & Mode 2 (classic -> minimal white-label) -->
    <div
      v-else
      class="oh-site pearl-ui subsite-home"
      :data-template="homeTheme === 'classic' ? 'minimal' : 'editorial'"
    >
      <PaperGrid :interactive="homeTheme !== 'classic'" :brand="brandName" />
      <div class="oh-site-shell">
        <header class="oh-site-header">
          <a href="/" class="oh-site-brand">
            <img v-if="brandLogo" :src="brandLogo" alt="" width="28" height="28" />
            <span>{{ brandName }}<b>✦</b></span>
          </a>
          <span class="oh-site-route">API GATEWAY</span>
          <nav class="oh-site-nav" aria-label="站点导航">
            <a href="/docs">01 开发文档</a>
            <a href="/model-plaza">02 模型目录</a>
            <a v-if="contactInfo && contactInfo.startsWith('http')" :href="contactInfo" target="_blank" rel="noopener noreferrer">03 联系支持</a>
          </nav>
          <button type="button" class="oh-site-console" @click="toggleSiteTheme">
            {{ isDark ? '浅色' : '深色' }}
          </button>
          <a class="oh-site-console" :href="isAuthenticated ? '/dashboard' : '/login'">
            {{ isAuthenticated ? '控制台' : '登录' }}
          </a>
          <a
            v-if="!isAuthenticated"
            class="oh-site-button"
            style="min-height: 38px; padding: 7px 14px;"
            href="/register"
          >
            免费注册
          </a>
        </header>

        <main class="oh-site-main">
          <section class="oh-home-hero">
            <div class="oh-home-copy">
              <span class="oh-site-eyebrow">{{ brandName }} · ENTERPRISE AI GATEWAY</span>
              <h1>一个接口，<em>直连全球模型</em></h1>
              <p class="oh-home-description">{{ brandSubtitle }}</p>
              <div class="oh-site-actions">
                <a class="oh-site-button" :href="isAuthenticated ? '/dashboard' : '/register'">
                  {{ isAuthenticated ? '进入控制台' : '免费注册获取 Key' }}
                </a>
                <a class="oh-site-button secondary" :href="isAuthenticated ? '/tickets' : '/docs'">
                  {{ isAuthenticated ? '工单与开票支持' : '查看接入文档' }}
                </a>
              </div>
            </div>

            <div class="subsite-switchboard">
              <div class="subsite-switchboard-head">
                <span>LIVE SWITCHBOARD · 实时接入协议</span>
                <b>99.9% UP</b>
              </div>
              <pre class="subsite-switchboard-code"><code>curl {{ currentOrigin }}/v1/chat/completions \
  -H "Authorization: Bearer sk-your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "claude-sonnet-4-5",
    "messages": [
      {"role": "user", "content": "Hello {{ brandName }}"}
    ]
  }'</code></pre>
              <div class="subsite-switchboard-stats">
                <div><strong>8+</strong><span>主流模型平台</span></div>
                <div><strong>3</strong><span>原生协议透传</span></div>
                <div><strong>24/7</strong><span>多池容灾调度</span></div>
              </div>
            </div>
          </section>

          <section class="oh-home-section">
            <div class="oh-section-head">
              <span>01 // CAPABILITIES</span>
              <h2>{{ brandName }} 核心能力矩阵</h2>
            </div>
            <div class="oh-capabilities">
              <article class="oh-capability">
                <span class="oh-step-number">01</span>
                <h3>统一兼容接口</h3>
                <p>一个 API Key 聚合 OpenAI SDK、Claude Code、Codex 与主流开发 IDE，无需修改业务代码。</p>
                <a href="/docs">查阅客户端配置指南 →</a>
              </article>
              <article class="oh-capability">
                <span class="oh-step-number">02</span>
                <h3>实时透明计费</h3>
                <p>毫秒级令牌用量追踪、分组倍率透明展示与额度并发保护，每一笔调用皆可追溯审计。</p>
                <a href="/model-plaza">浏览模型广场报价 →</a>
              </article>
              <article class="oh-capability">
                <span class="oh-step-number">03</span>
                <h3>专属工单支持</h3>
                <p>内置站内工单排查、截图直传与在线充值流转，随时直达 {{ brandName }} 专属支持团队。</p>
                <a :href="isAuthenticated ? '/tickets' : '/register'">{{ isAuthenticated ? '前往工单中心 →' : '立即注册体验 →' }}</a>
              </article>
            </div>
          </section>
        </main>

        <footer class="oh-site-footer">
          <a href="/">{{ brandName }} / {{ new Date().getFullYear() }}</a>
          <span>{{ footerText }}{{ contactInfo && !contactInfo.startsWith('http') ? ` · ${contactInfo}` : '' }}</span>
          <a href="/docs">开发文档</a>
        </footer>
      </div>
    </div>
  </template>

  <div v-else class="pearl-public-redirect">
    <a class="pearl-public-redirect-link" href="/">返回首页</a>
  </div>
</template>
<style scoped>
.subsite-switchboard {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  padding: clamp(22px, 3vw, 34px);
  border-left: 2px solid var(--site-line);
  background: color-mix(in srgb, var(--site-paper) 92%, var(--site-ink) 4%);
}
.oh-site[data-template='minimal'] .subsite-switchboard {
  border-left-width: 1px;
}
.subsite-switchboard-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font: 11px ui-monospace, monospace;
  color: var(--site-muted);
}
.subsite-switchboard-head b {
  color: var(--site-red);
}
.subsite-switchboard-code {
  margin: 18px 0;
  padding: 16px;
  overflow-x: auto;
  border: 1px solid var(--site-line);
  background: var(--site-paper);
  font: 12px/1.65 ui-monospace, monospace;
  color: var(--site-ink);
}
.oh-site[data-template='minimal'] .subsite-switchboard-code {
  border-radius: 10px;
}
.subsite-switchboard-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  padding-top: 16px;
  border-top: 1px solid color-mix(in srgb, var(--site-line) 28%, transparent);
  text-align: center;
}
.subsite-switchboard-stats strong {
  display: block;
  font-size: 1.05rem;
  font-weight: 700;
}
.subsite-switchboard-stats span {
  font-size: 11px;
  color: var(--site-muted);
}
@media (max-width: 720px) {
  .subsite-switchboard {
    border-left: 0;
    border-top: 2px solid var(--site-line);
  }
  .oh-site[data-template='minimal'] .subsite-switchboard {
    border-top-width: 1px;
  }
}
.pearl-public-redirect {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 24px;
}
.pearl-public-redirect-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 18px;
  border-radius: 999px;
  border: 1px solid var(--border, rgba(15, 23, 42, 0.14));
  background: var(--surface, #ffffff);
  color: var(--text, #0f172a);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
}
</style>
