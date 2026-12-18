<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getActivePinia } from 'pinia'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Braces,
  SquareTerminal,
  Menu,
  ShieldCheck,
  X,
} from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import PearlAppearance from '@/ui/pearl/components/PearlAppearance.vue'
import { resolveApiBase } from './siteConfig'
import PublicCopy from './PublicCopy.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import PaperGrid from './PaperGrid.vue'
import './public-site.css'

type SubsiteHomeTheme = 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom'

interface InjectedPublicConfig {
  api_base_url?: string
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
    '一把 API 密钥就能接入多种模型。选好客户端，复制对应的配置即可开始。',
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
  if (raw === 'classic' || raw === 'terminal' || raw === 'editorial' || raw === 'custom') return raw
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
const isAuthenticated = computed(() => Boolean(authStore?.isAuthenticated))
const mobileMenuOpen = ref(false)
const apiBase = computed(() => resolveApiBase(appStore?.apiBaseUrl || readInjectedPublicConfig().api_base_url || '', window.location.origin))
const clients = [
  { id: 'codex', name: 'Codex', icon: 'gpt', protocol: 'Responses', title: '在 Codex 里添加网关', hint: '用 ChatGPT 账号登录 Codex，在「设置 → 模型提供商」中添加网关。选择 API key 验证，环境变量栏只填变量名。', env: 'SUB2API_API_KEY', versioned: true },
  { id: 'claude-code', name: 'Claude Code', icon: 'claude', protocol: 'Messages', title: '配置 Claude Code', hint: '将下方根地址设为 ANTHROPIC_BASE_URL，再用下面的环境变量保存密钥。重新打开终端，运行 claude。', env: 'ANTHROPIC_AUTH_TOKEN', versioned: false },
  { id: 'gemini-cli', name: 'Gemini CLI', icon: 'gemini', protocol: 'Gemini', title: '配置 Gemini CLI', hint: '将下方根地址设为 GOOGLE_GEMINI_BASE_URL，在本机设置密钥环境变量，然后运行 gemini。', env: 'GEMINI_API_KEY', versioned: false },
  { id: 'opencode', name: 'OpenCode', icon: '', protocol: 'OpenAI', title: '在 OpenCode 里添加提供商', hint: '选择 OpenAI 兼容协议，将下方地址填入 options.baseURL，使用 {env:SUB2API_API_KEY} 引用本机密钥。', env: 'SUB2API_API_KEY', versioned: true },
  { id: 'sdk-tools', name: 'SDK', icon: '', protocol: 'OpenAI', title: '连接 OpenAI SDK', hint: '将客户端的 baseURL（Python 中为 base_url）设为下方地址。在本机设置密钥，从环境变量读取并传给客户端。', env: 'SUB2API_API_KEY', versioned: true },
]
const selected = ref(0)
const client = computed(() => clients[selected.value])
const fields = computed(() => [
  { label: '服务地址', labelEn: 'Base URL', value: apiBase.value + (client.value.versioned ? '/v1' : '') },
  { label: '密钥环境变量', labelEn: 'Environment variable', value: client.value.env },
])

// Subsites configured with a custom external homepage redirect on mount.
onMounted(async () => {
  if (appStore && !appStore.publicSettingsLoaded) {
    try {
      await appStore.fetchPublicSettings()
    } catch {
      // Ignore transient settings errors and rely on injected config fallback.
    }
  }
  if (isSubsite.value && homeTheme.value === 'custom' && safeCustomUrl.value) {
    window.location.replace(safeCustomUrl.value)
  }
})
</script>

<template>
  <!-- Mode: Custom External Homepage Redirect Fallback -->
  <div v-if="isSubsite && homeTheme === 'custom'" class="oh-site pearl-ui subsite-home sh-root" data-home-theme="classic" data-template="minimal">
    <PaperGrid :interactive="false" :brand="brandName" />
    <div class="sh-container">
      <header class="sh-header">
        <a href="/" class="sh-brand">
          <img v-if="brandLogo" :src="brandLogo" alt="" width="30" height="30" class="sh-brand-logo" />
          <span v-else class="sh-brand-mark" aria-hidden="true">{{ brandName.slice(0, 1).toUpperCase() }}</span>
          <span class="sh-brand-name">{{ brandName }}</span>
        </a>
        <div class="sh-header-actions">
          <a href="/docs" class="sh-nav-link">开发文档</a>
          <a class="sh-btn sh-btn-primary" :href="isAuthenticated ? '/dashboard' : '/login'">
            {{ isAuthenticated ? '进入控制台' : '登录控制台' }}
          </a>
        </div>
      </header>
      <main class="sh-main">
        <section class="sh-redirect-card">
          <span class="sh-badge">{{ brandName }} · EXTERNAL PORTAL</span>
          <h1>正在前往独立官网</h1>
          <p class="sh-lead">
            {{
              safeCustomUrl
                ? '若浏览器未自动跳转，请点击下方按钮前往站点外部官网，或直接进入 API 控制台。'
                : '当前自定义跳转地址无效或指向本站域名，已为您安全回退至控制台入口。'
            }}
          </p>
          <div class="sh-cta-row">
            <a v-if="safeCustomUrl" class="sh-btn sh-btn-primary" :href="safeCustomUrl" rel="noopener noreferrer">
              立即前往官网
              <ArrowUpRight :size="15" />
            </a>
            <a class="sh-btn sh-btn-secondary" :href="isAuthenticated ? '/dashboard' : '/login'">
              {{ isAuthenticated ? '进入控制台' : '登录控制台' }}
            </a>
          </div>
        </section>
      </main>
      <footer class="sh-footer">
        <span>{{ brandName }} · {{ new Date().getFullYear() }}</span>
        <span>{{ footerText }}</span>
        <a href="/docs">开发文档</a>
      </footer>
    </div>
  </div>

  <!-- Built-in Themes: flagship | classic | terminal | editorial -->
  <div
    v-else
    class="oh-site pearl-ui subsite-home sh-root sh-landing"
    :data-home-theme="homeTheme"
    :data-template="homeTheme === 'editorial' ? 'editorial' : 'minimal'"
  >
    <PaperGrid :interactive="homeTheme === 'editorial'" :brand="brandName" />


    <div class="sh-container">
      <header class="sh-header">
        <a href="/" class="sh-brand">
          <img v-if="brandLogo" :src="brandLogo" alt="" width="30" height="30" class="sh-brand-logo" />
          <span v-else class="sh-brand-mark" aria-hidden="true">{{ brandName.slice(0, 1).toUpperCase() }}</span>
          <span class="sh-brand-name">{{ brandName }}</span>

        </a>

        <nav class="sh-nav" :class="{ 'is-open': mobileMenuOpen }" aria-label="站点导航">
          <a href="/model-plaza" class="sh-nav-link" @click="mobileMenuOpen = false">模型广场</a>
          <a href="/docs" class="sh-nav-link" @click="mobileMenuOpen = false">开发文档</a>
          <a v-if="!isAuthenticated" class="sh-nav-link sh-mobile-login" href="/login">登录</a>
          <a href="/docs?page=agent-setup" class="sh-nav-link" @click="mobileMenuOpen = false">Agent 配置</a>
          <a
            v-if="contactInfo && contactInfo.startsWith('http')"
            :href="contactInfo"
            target="_blank"
            rel="noopener noreferrer"
            class="sh-nav-link"
            @click="mobileMenuOpen = false"
          >
            联系支持
            <ArrowUpRight :size="13" />
          </a>
        </nav>

        <div class="sh-header-actions">
          <PearlAppearance compact />
          <a class="sh-btn sh-btn-ghost" :class="{ 'is-login': !isAuthenticated }" :href="isAuthenticated ? '/dashboard' : '/login'">
            {{ isAuthenticated ? '控制台' : '登录' }}
          </a>
          <a v-if="!isAuthenticated" class="sh-btn sh-btn-primary" href="/register">
            免费注册
            <ArrowRight :size="14" />
          </a>
          <button
            type="button"
            class="sh-menu-btn"
            :aria-expanded="mobileMenuOpen"
            aria-label="切换导航菜单"
            @click="mobileMenuOpen = !mobileMenuOpen"
          >
            <X v-if="mobileMenuOpen" :size="18" />
            <Menu v-else :size="18" />
          </button>
        </div>
      </header>

      <main class="sh-stage">
        <section class="sh-intro">
          <p class="sh-kicker">{{ brandName }} 模型服务</p>
          <h1>在熟悉的工具里，<br><em>用上主流模型。</em></h1>
          <p class="sh-lead">{{ brandSubtitle }}</p>
          <div class="sh-cta-row">
            <a class="sh-btn sh-btn-primary sh-btn-lg" href="/keys">{{ isAuthenticated ? '管理 API 密钥' : '创建 API 密钥' }} <ArrowRight :size="17" /></a>
            <a class="sh-btn sh-btn-secondary sh-btn-lg" href="/docs"><BookOpen :size="16" />接入文档</a>
          </div>
          <a class="sh-browse" href="/model-plaza">
            <ModelIcon v-for="id in ['gpt','claude','gemini','deepseek','grok']" :key="id" :model="id" size="21px" aria-hidden="true" />
            <span>浏览模型与价格</span><ArrowUpRight :size="14" />
          </a>
        </section>
        <section class="sh-bench" aria-label="接入工作台">
          <header><h2>接入工作台</h2><a href="/docs?page=agent-setup"><BookOpen :size="15" />完整教程<ArrowUpRight :size="14" /></a></header>
          <div class="sh-client-tabs" role="group" aria-label="选择客户端">
            <button v-for="(option, i) in clients" :key="option.id" :aria-pressed="selected === i" type="button" @click="selected = i">
              <ModelIcon v-if="option.icon" :model="option.icon" size="17px" aria-hidden="true" />
              <SquareTerminal v-else-if="option.id === 'opencode'" :size="16" /><Braces v-else :size="16" />{{ option.name }}
            </button>
          </div>
          <div :key="client.id" class="sh-settings">
            <h3>{{ client.title }} <small>{{ client.protocol }}</small></h3>
            <p>{{ client.hint }}</p>
            <div v-for="field in fields" :key="field.label" class="sh-field">
              <strong>{{ field.label }} <span>{{ field.labelEn }}</span></strong>
              <div><code>{{ field.value }}</code><PublicCopy :value="field.value" :label="field.label" /></div>
            </div>
          </div>
          <footer><span><ShieldCheck :size="16" />请将密钥保存在本机。</span><a :href="'/docs?page=' + client.id">{{ client.name }} 接入指南<ArrowRight :size="15" /></a></footer>
        </section>
      </main>
      <footer class="sh-footer">
        <div class="sh-footer-brand">
          <span>{{ footerText }}{{ contactInfo && !contactInfo.startsWith('http') ? ` · ${contactInfo}` : '' }}</span>
        </div>
        <div class="sh-footer-links">
          <a href="/model-plaza">模型广场</a>
          <a href="/docs">开发文档</a>
          <a v-if="/^https?:\/\//i.test(contactInfo)" :href="contactInfo" rel="noopener noreferrer">联系支持 ↗</a>
          <a :href="isAuthenticated ? '/dashboard' : '/login'">{{ isAuthenticated ? '控制台' : '登录' }}</a>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
/* Base palette-adaptive system: harmonizes seamlessly with all 18 AI-Design-System v1.21.0 palettes & light/dark modes */
.sh-root {
  --sh-bg: var(--canvas, #f6f7f9);
  --sh-surface: var(--surface, #ffffff);
  --sh-surface-soft: var(--surface-soft, #f1f3f6);
  --sh-text: var(--text, #111827);
  --sh-muted: var(--muted, #5c6470);
  --sh-border: var(--border, rgba(15, 23, 42, 0.1));
  --sh-accent: var(--accent, #0b66e4);
  --sh-accent-soft: var(--accent-soft, rgba(11, 102, 228, 0.1));
  --sh-radius-panel: var(--radius-panel, 16px);
  --sh-radius-control: var(--radius-control, 10px);
  --sh-shadow: 0 18px 42px -24px color-mix(in srgb, var(--sh-text) 16%, transparent);
  --sh-border-width: 1px;

  position: relative;
  isolation: isolate;
  min-height: 100dvh;
  padding: clamp(16px, 2.6vw, 28px) clamp(16px, 3.6vw, 44px) 36px;
  background: var(--sh-bg);
  color: var(--sh-text);
  font-family: var(--font-sans, 'Geist Variable', -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif);
}

.sh-root :deep(.oh-paper-grid) {
  opacity: 0.34;
}

.sh-ambient {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background:
    radial-gradient(60% 42% at 18% 0%, color-mix(in srgb, var(--sh-accent) 11%, transparent), transparent 72%),
    radial-gradient(48% 36% at 88% 8%, color-mix(in srgb, var(--sh-accent) 7%, transparent), transparent 70%);
}

.sh-container {
  position: relative;
  z-index: 2;
  max-width: 1240px;
  margin-inline: auto;
  min-width: 0;
}

/* Header */
.sh-header {
  position: sticky;
  top: 14px;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 18px;
  min-height: 60px;
  padding: 10px 16px;
  border: var(--sh-border-width) solid var(--sh-border);
  border-radius: var(--sh-radius-panel);
  background: color-mix(in srgb, var(--sh-surface) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 8px 28px -18px color-mix(in srgb, var(--sh-text) 18%, transparent);
}

.sh-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: var(--sh-text);
  text-decoration: none;
  font-weight: 650;
  letter-spacing: -0.025em;
}

.sh-brand-logo {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  object-fit: contain;
  flex: none;
}

.sh-brand-mark {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--sh-accent);
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
  flex: none;
}

.sh-brand-name {
  font-family: var(--font-display, var(--font-sans));
  font-size: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sh-brand-tag {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--sh-border);
  background: var(--sh-surface-soft);
  color: var(--sh-muted);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10.5px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.sh-nav {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.sh-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 7px 11px;
  border-radius: 8px;
  color: var(--sh-muted);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  transition: color 160ms ease, background-color 160ms ease;
}

.sh-nav-link:hover {
  color: var(--sh-text);
  background: var(--sh-surface-soft);
}

.sh-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.sh-menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  border: 1px solid var(--sh-border);
  background: var(--sh-surface-soft);
  color: var(--sh-text);
  cursor: pointer;
}

/* Buttons */
.sh-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 36px;
  padding: 0 14px;
  border-radius: var(--sh-radius-control);
  border: var(--sh-border-width) solid transparent;
  font-size: 13px;
  font-weight: 580;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: transform 160ms ease, background-color 160ms ease, border-color 160ms ease, color 160ms ease, box-shadow 160ms ease;
}

.sh-btn-lg {
  min-height: 44px;
  padding: 0 20px;
  font-size: 14px;
}

.sh-btn-primary {
  background: var(--sh-accent);
  color: #ffffff;
  box-shadow: 0 8px 20px -10px color-mix(in srgb, var(--sh-accent) 72%, transparent);
}

.sh-btn-primary:hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
}

.sh-btn-secondary {
  background: var(--sh-surface);
  border-color: var(--sh-border);
  color: var(--sh-text);
}

.sh-btn-secondary:hover {
  border-color: color-mix(in srgb, var(--sh-accent) 42%, var(--sh-border));
  background: var(--sh-surface-soft);
}

.sh-btn-ghost {
  background: transparent;
  border-color: var(--sh-border);
  color: var(--sh-text);
}

.sh-btn-ghost:hover {
  background: var(--sh-surface-soft);
}

/* Main */
.sh-main {
  margin-top: clamp(24px, 3.6vw, 44px);
  display: flex;
  flex-direction: column;
  gap: clamp(28px, 4vw, 52px);
}

.sh-lead {
  max-width: 48ch;
  color: var(--sh-muted);
  font-size: 15px;
  line-height: 1.75;
  text-wrap: pretty;
}

.sh-cta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.sh-redirect-card {
  max-width: 680px;
  margin: 40px auto;
  padding: 36px;
  border: 1px solid var(--sh-border);
  border-radius: var(--sh-radius-panel);
  background: var(--sh-surface);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.sh-redirect-card h1 {
  font-size: clamp(1.7rem, 3vw, 2.3rem);
  font-weight: 660;
}

/* Footer */
.sh-footer {
  margin-top: clamp(32px, 4vw, 52px);
  padding-top: 22px;
  border-top: 1px solid var(--sh-border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  font-size: 12.5px;
  color: var(--sh-muted);
}

.sh-footer-brand {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.sh-footer-brand strong {
  color: var(--sh-text);
  font-weight: 620;
}

.sh-footer-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}

.sh-footer-links a {
  color: var(--sh-muted);
  text-decoration: none;
}

.sh-footer-links a:hover {
  color: var(--sh-text);
}
@media (max-width: 780px) {
  .sh-header {
    flex-wrap: wrap;
    gap: 10px;
  }
  .sh-brand {
    margin-right: auto;
  }
  .sh-brand-tag {
    display: none;
  }
  .sh-menu-btn {
    display: inline-flex;
  }
  .sh-nav {
    display: none;
    order: 4;
    flex: 1 0 100%;
    flex-direction: column;
    align-items: stretch;
    padding-top: 8px;
    border-top: 1px solid var(--sh-border);
  }
  .sh-nav.is-open {
    display: flex;
}
}
.sh-landing {padding:0; --sh-radius-panel:18px;--sh-radius-control:9px}
.sh-landing:is([data-home-theme=flagship],[data-home-theme=editorial]) {
  --sh-bg:#faf5eb;--sh-text:#302922;--sh-muted:#705f50;--sh-accent:#ac4129;--sh-surface:#fffcf7;--sh-surface-soft:#f8f3eb;--sh-border:#e5d8c7;
  background:radial-gradient(ellipse at 34% 81%,#f9c28952,transparent 51%),radial-gradient(ellipse at 90% 14%,#fbe6cb70,transparent 50%),var(--sh-bg);
}
:global(html:is(.dark,[data-theme=dark]) .sh-landing:is([data-home-theme=flagship],[data-home-theme=editorial])) {
  --sh-bg:#191814;--sh-text:#f4eee5;--sh-muted:#c9bcae;--sh-accent:#f09a77;--sh-surface:#26231f;--sh-surface-soft:#302c25;--sh-border:#493f36;
  background:radial-gradient(ellipse at 35% 78%,#9f542530,transparent 52%),var(--sh-bg);
}
.sh-landing .sh-container {max-width:none;display:flex;flex-direction:column;min-height:100dvh;--inset:max(calc((100vw - 1296px) / 2),4vw)}
.sh-landing .sh-header,.sh-landing .sh-footer {padding-inline:var(--inset);border-radius:0;background:color-mix(in srgb,var(--sh-surface) 65%,transparent);box-shadow:none;margin:0}
.sh-landing .sh-header {top:0;min-height:76px;border-width:0 0 1px;justify-content:space-between}
.sh-landing .sh-footer {padding-block:24px;overflow-wrap:anywhere}
.sh-landing .sh-nav {margin:0} @media(min-width:421px){.sh-mobile-login{display:none}}
.sh-landing .sh-nav-link {font-size:14px;color:var(--sh-text)}
.sh-landing .sh-brand-name {font:600 22px/1.4 'Noto Serif SC','Songti SC',SimSun,serif;max-width:19vw}
.sh-landing .sh-brand-mark,.sh-landing .sh-brand-logo {width:36px;height:36px}
.sh-landing .sh-btn-primary,.sh-landing .sh-brand-mark {color:white;background:#ae442c}
.sh-landing .sh-btn-primary:hover {background:#92351e}
.sh-stage {position:relative;isolation:isolate;flex:1;display:grid;grid-template-columns:minmax(0,.91fr) minmax(0,1fr);gap:4vw;align-items:center;padding:clamp(36px,5vw,86px) var(--inset) clamp(148px,12vw,240px)}
.sh-landing:is([data-home-theme=flagship],[data-home-theme=editorial]) .sh-stage:before {content:'';position:absolute;inset:0;background:url('./lake.webp') center bottom/100% auto no-repeat;pointer-events:none;z-index:-1}
:global(html:is(.dark,[data-theme=dark]) .sh-landing .sh-stage:before) {opacity:.58;filter:brightness(.76)}
.sh-kicker,.sh-browse,.sh-bench :is(header,footer,h3,a,button),.sh-field>div,.sh-bench footer span,.sh-client-tabs {display:flex;align-items:center;gap:7px}
.sh-intro {min-width:0;overflow-wrap:anywhere;padding-bottom:24px}
.sh-kicker {color:var(--sh-accent);font-size:14px;letter-spacing:.06em;font-weight:550;gap:14px}
.sh-kicker:before {content:'';width:30px;border-top:1px solid;flex:none}
.sh-intro h1 {font:500 clamp(34px,4.05vw,62px)/1.34 'Noto Serif SC','Songti SC',SimSun,serif;letter-spacing:-.045em;margin:20px 0 24px}
.sh-intro em {color:var(--sh-accent);font-style:normal}
.sh-intro .sh-lead {max-width:24em;font-size:17px;line-height:1.95;text-wrap:balance}
.sh-intro .sh-cta-row {margin:30px 0 36px;gap:14px}
.sh-intro .sh-btn {min-height:49px;padding:0 23px;gap:12px;font-size:15px}
.sh-browse {width:fit-content;color:var(--sh-muted);font-size:14px;gap:14px}
.sh-browse span {padding-left:15px;border-left:1px solid var(--sh-border)}
.sh-bench {min-width:0;border:1px solid var(--sh-border);border-radius:var(--sh-radius-panel);background:var(--sh-surface);padding:clamp(20px,2.1vw,34px) clamp(20px,2.1vw,34px) 22px;box-shadow:0 20px 55px -24px #6439112b,0 2px 5px #57270106,inset 0 1px 0 #fff3}
.sh-bench :is(header,footer,h3),.sh-field>div,.sh-client-tabs {justify-content:space-between}
.sh-bench h2 {font-weight:630;font-size:22px}
.sh-bench header a,.sh-bench footer {font-size:13px;color:var(--sh-muted)}
.sh-client-tabs {gap:12px;margin:16px 0 26px;border-bottom:1px solid var(--sh-border);overflow:auto;scrollbar-width:thin}
.sh-client-tabs button {white-space:nowrap;flex:none;font-size:14px;cursor:pointer;font-weight:500;color:var(--sh-muted);padding:14px 0;border-bottom:2px solid transparent}
.sh-client-tabs button[aria-pressed=true] {color:var(--sh-accent);border-color:currentColor}
.sh-settings h3 {font-size:18px;font-weight:590}
.sh-settings small {padding:3px 7px;border-radius:5px;background:var(--sh-surface-soft);font:12px ui-monospace,monospace;color:var(--sh-muted)}
.sh-settings p {margin:10px 0 22px;font-size:15px;line-height:1.86;color:var(--sh-muted);overflow-wrap:anywhere;min-height:3.72em}
.sh-field {margin:18px 0;font-size:14px}
.sh-field strong {font-weight:570}
.sh-field strong span {font-size:13px;color:var(--sh-muted);font-weight:400;margin-left:7px}
.sh-field>div {margin-top:9px;min-height:50px;padding:4px 10px 4px 16px;background:var(--sh-surface-soft);border:1px solid var(--sh-border);border-radius:var(--sh-radius-control)}
.sh-field code {font:14px/1.55 ui-monospace,Consolas,monospace;overflow-wrap:anywhere;user-select:all}
.sh-bench footer {margin-top:27px;padding-top:20px;border-top:1px solid var(--sh-border);flex-wrap:wrap}
.sh-bench footer a,.sh-bench header a:hover,.sh-browse:hover,.sh-client-tabs button:hover {color:var(--sh-accent)}
.sh-bench footer a {font-size:14px;font-weight:550}
.sh-landing[data-home-theme=terminal] {--sh-radius-panel:6px;--sh-radius-control:4px}
.sh-landing[data-home-theme=terminal] .sh-intro h1 {font-family:monospace}
.sh-landing:is([data-home-theme=terminal],[data-home-theme=classic]) :is(.sh-btn-primary,.sh-brand-mark) {background:var(--sh-accent)}
.sh-landing:is([data-home-theme=terminal],[data-home-theme=classic]) .sh-stage {padding-bottom:6vw}
.sh-landing[data-home-theme=editorial] {--sh-radius-panel:6px;--sh-radius-control:4px}
@media(max-width:1120px) {
  .sh-stage {grid-template-columns:minmax(0,.8fr) minmax(0,1fr);gap:3vw}
  .sh-intro h1 {font-size:3.9vw}
  .sh-client-tabs button {font-size:13px;gap:4px}
  .sh-browse {gap:9px}
}
@media(max-width:960px) {
  .sh-stage {grid-template-columns:100%;padding-block:44px 145px;justify-items:center;gap:32px}
  .sh-intro {text-align:center;padding-bottom:0}
  .sh-intro h1 {font-size:clamp(33px,7vw,48px);margin:12px 0}
  .sh-bench {width:min(100%,640px)}
  .sh-browse,.sh-intro .sh-lead {margin:auto}
  .sh-intro .sh-cta-row {justify-content:center;margin:20px 0}
  .sh-kicker {justify-content:center}
  .sh-kicker:before {display:none}
  .sh-landing .sh-stage:before {background-size:max(100%,860px) auto!important}
}
@media(max-width:780px) {
  .sh-landing .sh-header {min-height:60px;gap:6px}
  .sh-landing .sh-header-actions {gap:4px}
  .sh-landing .sh-brand {flex:1}
  .sh-landing .sh-brand-name {font-size:17px;max-width:none}
  .sh-landing .sh-brand-logo,.sh-landing .sh-brand-mark {height:29px;width:29px}
  .sh-landing .sh-header .sh-btn {padding-inline:8px;font-size:12px}
  .sh-header-actions .sh-btn svg {display:none}
  .sh-landing .sh-nav {align-items:start}
  .sh-landing .sh-footer {padding-block:18px}
  .sh-bench {padding:19px 16px}
  .sh-stage {padding-top:32px;gap:25px}
  .sh-kicker,.sh-browse {font-size:12px}
  .sh-intro .sh-lead {font-size:14px;line-height:1.8;max-width:19em}
  .sh-intro .sh-btn {font-size:13px;min-height:43px;padding-inline:15px;gap:7px}
  .sh-intro .sh-cta-row {gap:9px;margin:18px 0}
  .sh-bench h2 {font-size:18px}
  .sh-client-tabs {margin:6px 0 17px;gap:20px;scrollbar-width:none}
  .sh-settings h3 {font-size:16px}
  .sh-settings p,.sh-field code {font-size:13px}
  .sh-field>div {padding-left:10px}
  .sh-bench footer {margin-top:18px;padding-top:16px}
  .sh-bench footer,.sh-bench footer a {font-size:12px}
}
@media(max-width:420px) { .sh-header .sh-btn-ghost.is-login {display:none} }
@media(prefers-reduced-motion:reduce) {.sh-btn,.sh-nav-link {transition:none}.sh-btn-primary:hover {transform:none}}
.sh-landing .sh-intro .sh-lead {text-wrap:pretty}
:global(html:is(.dark,[data-theme=dark]) .sh-landing .model-icon path[fill="#000000"]) {fill:currentColor}
@media(max-width:780px) {
  .sh-intro .sh-lead {max-width:100%}
  .sh-client-tabs {flex-wrap:wrap;justify-content:flex-start;gap:0 15px}
  .sh-client-tabs button {font-size:12px;padding:10px 0}
}
</style>
