<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getActivePinia } from 'pinia'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  KeyRound,
  Layers3,
  Menu,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import PearlAppearance from '@/ui/pearl/components/PearlAppearance.vue'
import PaperGrid from './PaperGrid.vue'
import './public-site.css'

type SubsiteHomeTheme = 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom'
type SnippetTab = 'curl' | 'openai' | 'claude' | 'codex'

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
    '统一接入主流大模型 API，提供高可用多池路由、全原生协议透传与实时透明计费控制台。',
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
const currentOrigin = computed(() => {
  if (typeof window === 'undefined') return 'https://api.example.com'
  return window.location.origin
})
const isAuthenticated = computed(() => Boolean(authStore?.isAuthenticated))
const mobileMenuOpen = ref(false)
const activeSnippet = ref<SnippetTab>('curl')
const copied = ref(false)

const snippetTabs: ReadonlyArray<{ id: SnippetTab; label: string; endpoint: string }> = [
  { id: 'curl', label: 'cURL', endpoint: 'POST /v1/chat/completions' },
  { id: 'openai', label: 'OpenAI SDK', endpoint: 'baseURL: /v1' },
  { id: 'claude', label: 'Claude Code', endpoint: 'ANTHROPIC_BASE_URL' },
  { id: 'codex', label: 'Codex CLI', endpoint: 'wire_api = "responses"' },
]

const currentSnippetEndpoint = computed(
  () => snippetTabs.find((tab) => tab.id === activeSnippet.value)?.endpoint ?? 'POST /v1/chat/completions',
)

const currentSnippetCode = computed(() => {
  const origin = currentOrigin.value
  const name = brandName.value
  if (activeSnippet.value === 'openai') {
    return `import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.API_KEY,
  baseURL: "${origin}/v1",
});

const res = await client.chat.completions.create({
  model: "claude-sonnet-4-5",
  messages: [{ role: "user", content: "Hello ${name}" }],
});`
  }
  if (activeSnippet.value === 'claude') {
    return `export ANTHROPIC_BASE_URL="${origin}"
export ANTHROPIC_AUTH_TOKEN="sk-your-key"
export ANTHROPIC_MODEL="claude-sonnet-4-5"

claude`
  }
  if (activeSnippet.value === 'codex') {
    return `# ~/.codex/config.toml
model_provider = "gateway"
model = "gpt-5.4"

[model_providers.gateway]
base_url = "${origin}/v1"
wire_api = "responses"
env_key = "API_KEY"`
  }
  return `curl -X POST "${origin}/v1/chat/completions" \\
  -H "Authorization: Bearer sk-your-key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "claude-sonnet-4-5",
    "messages": [
      {"role": "user", "content": "Hello ${name}"}
    ]
  }'`
})

const ecosystemClients = [
  { name: 'Claude Code', meta: 'Anthropic Messages' },
  { name: 'Codex CLI', meta: 'OpenAI Responses' },
  { name: 'Gemini CLI', meta: 'Gemini v1beta' },
  { name: 'OpenCode', meta: 'Multi-Protocol' },
  { name: 'Cursor / Cline', meta: 'IDE Agent' },
  { name: 'Cherry Studio', meta: 'Desktop & Mobile' },
  { name: 'Chatbox / Kelivo', meta: 'Mobile BYOK' },
  { name: 'Dify / n8n', meta: 'Workflow SDK' },
] as const

const workflowSteps = [
  {
    step: '01',
    title: '创建应用密钥',
    desc: '注册并进入控制台，按业务场景创建专用 API Key，绑定所需平台分组或开启自动分组调度。',
  },
  {
    step: '02',
    title: '替换 Base URL',
    desc: '将客户端或 SDK 的网关地址指向本站域名，保持原有代码与工具链习惯，零改造成本切换。',
  },
  {
    step: '03',
    title: '实时观测用量',
    desc: '毫秒级记录每次请求的模型、缓存命中率、分组倍率与实际扣费，账目清晰可追溯。',
  },
] as const

async function copySnippet() {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(currentSnippetCode.value)
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1800)
  } catch {
    // Ignore clipboard rejection in restricted contexts.
  }
}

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
    class="oh-site pearl-ui subsite-home sh-root"
    :data-home-theme="homeTheme"
    :data-template="homeTheme === 'editorial' ? 'editorial' : 'minimal'"
  >
    <PaperGrid :interactive="homeTheme === 'editorial'" :brand="brandName" />
    <div class="sh-ambient" aria-hidden="true" />

    <div class="sh-container">
      <header class="sh-header">
        <a href="/" class="sh-brand">
          <img v-if="brandLogo" :src="brandLogo" alt="" width="30" height="30" class="sh-brand-logo" />
          <span v-else class="sh-brand-mark" aria-hidden="true">{{ brandName.slice(0, 1).toUpperCase() }}</span>
          <span class="sh-brand-name">{{ brandName }}</span>
          <span class="sh-brand-tag">API Gateway</span>
        </a>

        <nav class="sh-nav" :class="{ 'is-open': mobileMenuOpen }" aria-label="站点导航">
          <a href="/model-plaza" class="sh-nav-link" @click="mobileMenuOpen = false">模型广场</a>
          <a href="/docs" class="sh-nav-link" @click="mobileMenuOpen = false">开发文档</a>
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
          <a class="sh-btn sh-btn-ghost" :href="isAuthenticated ? '/dashboard' : '/login'">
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

      <main class="sh-main">
        <!-- Hero -->
        <section class="sh-hero" :class="{ 'is-centered': homeTheme === 'classic' }">
          <div class="sh-hero-copy">
            <div class="sh-badge">
              <Sparkles v-if="homeTheme !== 'terminal'" :size="13" />
              <Terminal v-else :size="13" />
              <span>{{ brandName }} · UNIFIED AI GATEWAY</span>
            </div>

            <h1 class="sh-headline">
              一个接口，<span>直连全球主流大模型</span>
            </h1>

            <p class="sh-lead">{{ brandSubtitle }}</p>

            <div class="sh-cta-row">
              <a class="sh-btn sh-btn-primary sh-btn-lg" :href="isAuthenticated ? '/dashboard' : '/register'">
                {{ isAuthenticated ? '进入控制台' : '免费注册获取 Key' }}
                <ArrowRight :size="15" />
              </a>
              <a class="sh-btn sh-btn-secondary sh-btn-lg" :href="isAuthenticated ? '/model-plaza' : '/docs?page=agent-setup'">
                <BookOpen :size="15" />
                {{ isAuthenticated ? '查看模型与报价' : '查看接入与 Agent 文档' }}
              </a>
            </div>

            <dl class="sh-trust-metrics">
              <div>
                <dt>主流模型生态</dt>
                <dd>8+ 平台</dd>
              </div>
              <div>
                <dt>原生协议透传</dt>
                <dd>OpenAI · Claude · Gemini</dd>
              </div>
              <div>
                <dt>高可用保障</dt>
                <dd>多池容灾调度</dd>
              </div>
            </dl>
          </div>

          <!-- Interactive Multi-Protocol Workbench -->
          <div class="sh-workbench" aria-label="快速接入示例">
            <div class="sh-workbench-bar">
              <div class="sh-workbench-tabs" role="tablist" aria-label="接入协议示例">
                <button
                  v-for="tab in snippetTabs"
                  :key="tab.id"
                  type="button"
                  role="tab"
                  class="sh-workbench-tab"
                  :aria-selected="activeSnippet === tab.id"
                  @click="activeSnippet = tab.id"
                >
                  {{ tab.label }}
                </button>
              </div>
              <button type="button" class="sh-copy-btn" @click="copySnippet">
                <Check v-if="copied" :size="13" />
                <Copy v-else :size="13" />
                <span>{{ copied ? '已复制' : '复制' }}</span>
              </button>
            </div>

            <div class="sh-workbench-meta">
              <span class="sh-status-dot" aria-hidden="true" />
              <code>{{ currentSnippetEndpoint }}</code>
              <span class="sh-workbench-origin">{{ currentOrigin }}</span>
            </div>

            <pre class="sh-workbench-code"><code>{{ currentSnippetCode }}</code></pre>

            <div class="sh-workbench-foot">
              <span>原生流式 SSE &amp; Prompt 缓存透传</span>
              <a href="/docs">完整 API 参考 <ArrowUpRight :size="12" /></a>
            </div>
          </div>
        </section>

        <!-- Clean Static Client & Protocol Ecosystem Strip -->
        <section class="sh-ecosystem" aria-label="兼容客户端与协议生态">
          <div class="sh-section-label">
            <span>ECOSYSTEM</span>
            <p>即插即用兼容主流编程 Agent、聊天客户端与自动化工作流</p>
          </div>
          <div class="sh-ecosystem-grid">
            <div v-for="client in ecosystemClients" :key="client.name" class="sh-eco-pill">
              <strong>{{ client.name }}</strong>
              <span>{{ client.meta }}</span>
            </div>
          </div>
        </section>

        <!-- Capabilities Bento -->
        <section class="sh-section">
          <header class="sh-section-head">
            <span class="sh-section-kicker">01 // CAPABILITIES</span>
            <h2>为工程效率与稳定生产而构建</h2>
          </header>
          <div class="sh-bento">
            <article class="sh-card">
              <div class="sh-card-icon"><Layers3 :size="18" /></div>
              <h3>统一全原生协议接口</h3>
              <p>一把 API Key 无缝覆盖 OpenAI Chat / Responses、Anthropic Messages 与 Gemini v1beta，原有 SDK 与开发工具零代码改造直连。</p>
              <a href="/docs?page=agent-setup" class="sh-card-link">查看全端 Agent 接入指南 <ArrowRight :size="14" /></a>
            </article>

            <article class="sh-card">
              <div class="sh-card-icon"><Activity :size="18" /></div>
              <h3>透明倍率与毫秒级审计</h3>
              <p>模型广场直出官方基准单价与分组折后倍率，控制台逐条呈现输入输出、缓存命中与首字耗时，每笔开销清晰可核对。</p>
              <a href="/model-plaza" class="sh-card-link">浏览模型广场与实时报价 <ArrowRight :size="14" /></a>
            </article>

            <article class="sh-card">
              <div class="sh-card-icon"><ShieldCheck :size="18" /></div>
              <h3>独立密钥管控与专属支持</h3>
              <p>按项目签发隔离密钥，支持独立额度上限、有效期与自动分组容灾；内置工单支持与在线充值流转，随时直达 {{ brandName }} 支持团队。</p>
              <a :href="isAuthenticated ? '/tickets' : '/register'" class="sh-card-link">
                {{ isAuthenticated ? '前往工单支持中心' : '立即注册开通体验' }}
                <ArrowRight :size="14" />
              </a>
            </article>
          </div>
        </section>

        <!-- 3-Step Integration Rail -->
        <section class="sh-section">
          <header class="sh-section-head">
            <span class="sh-section-kicker">02 // QUICK START</span>
            <h2>三步完成首通调用</h2>
          </header>
          <div class="sh-steps">
            <article v-for="item in workflowSteps" :key="item.step" class="sh-step-card">
              <span class="sh-step-idx">{{ item.step }}</span>
              <h3>{{ item.title }}</h3>
              <p>{{ item.desc }}</p>
            </article>
          </div>
        </section>

        <!-- Final CTA Band -->
        <section class="sh-cta-band">
          <div class="sh-cta-band-copy">
            <span class="sh-section-kicker">GET STARTED</span>
            <h2>准备好接入 {{ brandName }} 了吗？</h2>
            <p>创建你的第一把应用密钥，即刻体验稳定的全球大模型聚合路由。</p>
          </div>
          <div class="sh-cta-row">
            <a class="sh-btn sh-btn-primary sh-btn-lg" :href="isAuthenticated ? '/keys' : '/register'">
              <KeyRound :size="15" />
              {{ isAuthenticated ? '管理 API 密钥' : '立即免费注册' }}
            </a>
            <a class="sh-btn sh-btn-secondary sh-btn-lg" href="/docs">
              阅读开发文档
            </a>
          </div>
        </section>
      </main>

      <footer class="sh-footer">
        <div class="sh-footer-brand">
          <strong>{{ brandName }}</strong>
          <span>{{ footerText }}{{ contactInfo && !contactInfo.startsWith('http') ? ` · ${contactInfo}` : '' }}</span>
        </div>
        <div class="sh-footer-links">
          <a href="/model-plaza">模型广场</a>
          <a href="/docs">开发文档</a>
          <a href="/docs?page=agent-setup">Agent 配置</a>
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

/* Hero */
.sh-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: clamp(24px, 4vw, 48px);
  align-items: center;
  padding: clamp(24px, 4vw, 46px);
  border: var(--sh-border-width) solid var(--sh-border);
  border-radius: calc(var(--sh-radius-panel) + 4px);
  background: var(--sh-surface);
  box-shadow: var(--sh-shadow);
}

.sh-hero.is-centered {
  grid-template-columns: minmax(0, 1fr);
  text-align: center;
  max-width: 980px;
  margin-inline: auto;
  width: 100%;
}

.sh-hero.is-centered .sh-hero-copy {
  align-items: center;
}

.sh-hero.is-centered .sh-lead {
  max-width: 56ch;
}

.sh-hero.is-centered .sh-trust-metrics {
  max-width: 680px;
  width: 100%;
}

.sh-hero.is-centered .sh-workbench {
  text-align: left;
  max-width: 760px;
  margin-inline: auto;
  width: 100%;
}

.sh-hero-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 20px;
  min-width: 0;
}

.sh-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--sh-accent) 26%, var(--sh-border));
  background: var(--sh-accent-soft);
  color: var(--sh-accent);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.sh-headline {
  font-family: var(--font-display, var(--font-sans));
  font-size: clamp(2.1rem, 4.1vw, 3.45rem);
  font-weight: 680;
  line-height: 1.12;
  letter-spacing: -0.04em;
  text-wrap: balance;
}

.sh-headline span {
  display: block;
  margin-top: 4px;
  color: var(--sh-accent);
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

.sh-trust-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  width: 100%;
  margin: 8px 0 0;
  padding-top: 18px;
  border-top: 1px solid var(--sh-border);
}

.sh-trust-metrics dt {
  font-size: 11.5px;
  color: var(--sh-muted);
  margin-bottom: 4px;
}

.sh-trust-metrics dd {
  margin: 0;
  font-size: 13.5px;
  font-weight: 630;
  color: var(--sh-text);
  font-variant-numeric: tabular-nums;
}

/* Workbench */
.sh-workbench {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: var(--sh-border-width) solid var(--sh-border);
  border-radius: var(--sh-radius-panel);
  background: var(--sh-surface-soft);
  overflow: hidden;
}

.sh-workbench-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--sh-border);
  background: color-mix(in srgb, var(--sh-surface) 84%, var(--sh-surface-soft));
}

.sh-workbench-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
}

.sh-workbench-tab {
  padding: 5px 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sh-muted);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11.5px;
  font-weight: 560;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
}

.sh-workbench-tab:hover {
  color: var(--sh-text);
}

.sh-workbench-tab[aria-selected='true'] {
  background: var(--sh-surface);
  border-color: var(--sh-border);
  color: var(--sh-accent);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--sh-text) 8%, transparent);
}

.sh-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid var(--sh-border);
  background: var(--sh-surface);
  color: var(--sh-muted);
  font-size: 11.5px;
  cursor: pointer;
  flex: none;
}

.sh-copy-btn:hover {
  color: var(--sh-text);
  border-color: color-mix(in srgb, var(--sh-accent) 40%, var(--sh-border));
}

.sh-workbench-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  border-bottom: 1px solid color-mix(in srgb, var(--sh-border) 75%, transparent);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  color: var(--sh-muted);
}

.sh-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #16a34a;
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.16);
  flex: none;
}

.sh-workbench-origin {
  margin-left: auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.78;
}

.sh-workbench-code {
  margin: 0;
  padding: 18px 16px;
  min-height: 210px;
  overflow-x: auto;
  background: var(--sh-surface);
  color: var(--sh-text);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12.5px;
  line-height: 1.68;
}

.sh-workbench-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-top: 1px solid var(--sh-border);
  font-size: 12px;
  color: var(--sh-muted);
}

.sh-workbench-foot a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--sh-accent);
  font-weight: 560;
  text-decoration: none;
}

/* Ecosystem Strip */
.sh-ecosystem {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 24px;
  border: var(--sh-border-width) solid var(--sh-border);
  border-radius: var(--sh-radius-panel);
  background: var(--sh-surface);
}

.sh-section-label {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12px;
}

.sh-section-label span,
.sh-section-kicker {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.12em;
  color: var(--sh-accent);
}

.sh-section-label p {
  font-size: 13px;
  color: var(--sh-muted);
}

.sh-ecosystem-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.sh-eco-pill {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 11px 13px;
  border: 1px solid var(--sh-border);
  border-radius: 10px;
  background: var(--sh-surface-soft);
}

.sh-eco-pill strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--sh-text);
}

.sh-eco-pill span {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  color: var(--sh-muted);
}

/* Sections */
.sh-section {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.sh-section-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sh-section-head h2 {
  font-family: var(--font-display, var(--font-sans));
  font-size: clamp(1.35rem, 2.4vw, 1.85rem);
  font-weight: 650;
  letter-spacing: -0.03em;
}

.sh-bento {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.sh-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
  border: var(--sh-border-width) solid var(--sh-border);
  border-radius: var(--sh-radius-panel);
  background: var(--sh-surface);
  transition: border-color 180ms ease, transform 180ms ease;
}

.sh-card:hover {
  border-color: color-mix(in srgb, var(--sh-accent) 36%, var(--sh-border));
  transform: translateY(-2px);
}

.sh-card-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--sh-accent-soft);
  color: var(--sh-accent);
  border: 1px solid color-mix(in srgb, var(--sh-accent) 22%, transparent);
}

.sh-card h3 {
  font-size: 16.5px;
  font-weight: 630;
  letter-spacing: -0.02em;
}

.sh-card p {
  font-size: 13.5px;
  line-height: 1.72;
  color: var(--sh-muted);
}

.sh-card-link {
  margin-top: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding-top: 6px;
  font-size: 13px;
  font-weight: 580;
  color: var(--sh-accent);
  text-decoration: none;
}

.sh-card-link:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

/* Steps */
.sh-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.sh-step-card {
  padding: 22px 24px;
  border: var(--sh-border-width) solid var(--sh-border);
  border-radius: var(--sh-radius-panel);
  background: var(--sh-surface);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sh-step-idx {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 12px;
  font-weight: 700;
  color: var(--sh-accent);
}

.sh-step-card h3 {
  font-size: 15.5px;
  font-weight: 620;
}

.sh-step-card p {
  font-size: 13px;
  line-height: 1.7;
  color: var(--sh-muted);
}

/* Final CTA Band */
.sh-cta-band {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: clamp(24px, 3.6vw, 36px);
  border: var(--sh-border-width) solid color-mix(in srgb, var(--sh-accent) 26%, var(--sh-border));
  border-radius: calc(var(--sh-radius-panel) + 2px);
  background: linear-gradient(125deg, color-mix(in srgb, var(--sh-accent) 9%, var(--sh-surface)), var(--sh-surface));
}

.sh-cta-band-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.sh-cta-band-copy h2 {
  font-family: var(--font-display, var(--font-sans));
  font-size: clamp(1.3rem, 2.2vw, 1.75rem);
  font-weight: 650;
  letter-spacing: -0.025em;
}

.sh-cta-band-copy p {
  font-size: 13.5px;
  color: var(--sh-muted);
}

/* Redirect fallback card */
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

/* ===========================================================
   TEMPLATE PERSONALITIES (data-home-theme)
   =========================================================== */

/* 2. Classic — Swiss Minimal Editorial */
.sh-root[data-home-theme='classic'] .sh-ambient {
  display: none;
}

.sh-root[data-home-theme='classic'] .sh-header,
.sh-root[data-home-theme='classic'] .sh-hero,
.sh-root[data-home-theme='classic'] .sh-ecosystem,
.sh-root[data-home-theme='classic'] .sh-card,
.sh-root[data-home-theme='classic'] .sh-step-card,
.sh-root[data-home-theme='classic'] .sh-cta-band {
  box-shadow: none;
  border-radius: 12px;
}

/* 3. Terminal — Precision Developer Console */
.sh-root[data-home-theme='terminal'] {
  --sh-radius-panel: 8px;
  --sh-radius-control: 6px;
}

.sh-root[data-home-theme='terminal'] .sh-root-grid,
.sh-root[data-home-theme='terminal'] .sh-hero,
.sh-root[data-home-theme='terminal'] .sh-card,
.sh-root[data-home-theme='terminal'] .sh-step-card {
  background-image: radial-gradient(color-mix(in srgb, var(--sh-border) 90%, transparent) 1px, transparent 1px);
  background-size: 20px 20px;
}

.sh-root[data-home-theme='terminal'] .sh-headline,
.sh-root[data-home-theme='terminal'] .sh-section-head h2 {
  font-family: var(--font-mono, ui-monospace, monospace);
  letter-spacing: -0.04em;
}

.sh-root[data-home-theme='terminal'] .sh-workbench-code {
  background: color-mix(in srgb, var(--sh-bg) 70%, var(--sh-surface));
}

/* 4. Editorial — Refined Warm Paper Craft */
.sh-root[data-home-theme='editorial'] {
  --sh-border-width: 1.5px;
  --sh-radius-panel: 4px;
  --sh-radius-control: 4px;
  --sh-border: color-mix(in srgb, var(--sh-text) 78%, transparent);
  --sh-shadow: 5px 5px 0 color-mix(in srgb, var(--sh-text) 85%, transparent);
}

.sh-root[data-home-theme='editorial'] :deep(.oh-paper-grid) {
  opacity: 0.72;
}

.sh-root[data-home-theme='editorial'] .sh-header,
.sh-root[data-home-theme='editorial'] .sh-card,
.sh-root[data-home-theme='editorial'] .sh-ecosystem,
.sh-root[data-home-theme='editorial'] .sh-step-card,
.sh-root[data-home-theme='editorial'] .sh-cta-band {
  box-shadow: 4px 4px 0 color-mix(in srgb, var(--sh-text) 82%, transparent);
}

.sh-root[data-home-theme='editorial'] .sh-btn-primary {
  border-color: color-mix(in srgb, var(--sh-text) 85%, transparent);
  box-shadow: 3px 3px 0 color-mix(in srgb, var(--sh-text) 85%, transparent);
}

@media (max-width: 1024px) {
  .sh-hero {
    grid-template-columns: minmax(0, 1fr);
  }
  .sh-ecosystem-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .sh-bento,
  .sh-steps {
    grid-template-columns: minmax(0, 1fr);
  }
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
  .sh-trust-metrics {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sh-btn,
  .sh-card,
  .sh-nav-link,
  .sh-workbench-tab {
    transition: none;
  }
  .sh-btn-primary:hover,
  .sh-card:hover {
    transform: none;
  }
}
</style>
