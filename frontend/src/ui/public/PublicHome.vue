<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { getActivePinia } from 'pinia'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Braces,
  SquareTerminal,
  ArrowDown,
  Pause,
  Play,
  ShieldCheck,
  Download,
  X,
  Plus,
} from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useI18n } from 'vue-i18n'
import PublicSiteLayout from './PublicSiteLayout.vue'
import { resolveApiBase } from './siteConfig'
import PublicCopy from './PublicCopy.vue'
import ModelIcon from '@/components/common/ModelIcon.vue'
import PaperGrid from './PaperGrid.vue'
import PublicStreamDemo, { type DemoId } from './PublicStreamDemo.vue'
import HomeProviderMarks from './HomeProviderMarks.vue'
import PublicHomeChapters from './PublicHomeChapters.vue'
import { assistantDownloads } from './docGuides'
import './public-site.css'
import './main-landing.css'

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
    (zh.value ? '从模型广场选好模型，接到每天都在用的开发工具里。每次调用的用量和费用，都能在控制台核对。' : 'Choose a model for the tools you already use. Track usage and cost per request in your console.'),
)
const brandLogo = computed(() => appStore?.siteLogo || readInjectedPublicConfig().site_logo || '')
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
const { locale } = useI18n()
const zh = computed(() => !String(locale.value).startsWith('en'))
const apiBase = computed(() => resolveApiBase(appStore?.apiBaseUrl || readInjectedPublicConfig().api_base_url || '', window.location.origin))
const clients = [
  { id: 'codex', name: 'Codex', icon: 'gpt', protocol: 'Responses', title: '在 Codex 里添加网关', hint: '用 ChatGPT 账号登录 Codex，在「设置 → 模型提供商」中添加网关。选择 API key 验证，环境变量栏只填变量名。', env: 'SUB2API_API_KEY', versioned: true },
  { id: 'claude-code', name: 'Claude Code', icon: 'claude', protocol: 'Messages', title: '配置 Claude Code', hint: '将下方根地址设为 ANTHROPIC_BASE_URL，再用下面的环境变量保存密钥。重新打开终端，运行 claude。', env: 'ANTHROPIC_AUTH_TOKEN', versioned: false },
  { id: 'gemini-cli', name: 'Gemini CLI', icon: 'gemini', protocol: 'Gemini', title: '配置 Gemini CLI', hint: '将下方根地址设为 GOOGLE_GEMINI_BASE_URL，在本机设置密钥环境变量，然后运行 gemini。', env: 'GEMINI_API_KEY', versioned: false },
  { id: 'opencode', name: 'OpenCode', icon: '', protocol: 'OpenAI', title: '配置 OpenCode', hint: '选择 OpenAI 兼容协议，将下方地址填入 options.baseURL，使用 {env:SUB2API_API_KEY} 引用本机密钥。', env: 'SUB2API_API_KEY', versioned: true },
  { id: 'sdk-tools', name: 'SDK', icon: '', protocol: 'OpenAI', title: '连接 OpenAI SDK', hint: '将客户端的 baseURL（Python 中为 base_url）设为下方地址。在本机设置密钥，从环境变量读取并传给客户端。', env: 'SUB2API_API_KEY', versioned: true },
] as const
const instructions = [
  'Sign in with ChatGPT. In Settings → Model providers, add a gateway and choose API key authentication. Enter only the variable name.',
  'Set ANTHROPIC_BASE_URL to the address below and store the key in the indicated variable. Restart your terminal and run claude.',
  'Set GOOGLE_GEMINI_BASE_URL to the address below and store your key in the indicated variable. Run gemini.',
  'Select the OpenAI-compatible provider, set options.baseURL and reference your key with {env:SUB2API_API_KEY}.',
  'Set baseURL (base_url in Python). Read the key from your environment and pass it to your client.',
]
const landing = ref<HTMLElement>()
const workbench = ref<HTMLElement>()
const marqueePaused = ref(false)
const demo = ref<DemoId>('code')
const stories = {
  code: {
    zh: ['从第一行代码，', '到', '产品上线', '一把 API 密钥，连接 GPT、Claude 和 Gemini。在 Codex 里写代码，用熟悉的 SDK 把流式对话接进产品。'],
    en: ['One API.', 'Build ', 'with AI', 'Connect GPT, Claude and Gemini with one key. Write code in Codex and add streaming replies to your app with your existing SDK.'],
  },
  chat: {
    zh: ['把复杂的问题，', '聊个', '明白', '同一个问题，交给不同模型来回答。用流式对话边读边想，再追问一句，让它换个更贴近日常的例子。'],
    en: ['One API.', 'Clear ', 'answers', 'Ask different models the same question. Read along as the answer streams in, then ask for an everyday example.'],
  },
  image: {
    zh: ['把一座城，', '写进', '一张海报', '给出城市、地标和喜欢的年代。让模型把滨海湾的天际线画进字母，再用参考图调整构图和色彩。'],
    en: ['One API.', 'A city ', 'in type', 'Name a city, its landmarks and an era. Draw the skyline inside the letters, then refine the palette with a reference image.'],
  },
  video: {
    zh: ['给一帧夕阳，', '添一段', '运镜', '从一张图或一句话开始。让镜头缓缓穿过山门，给湖面添几道涟漪，再调一调光影和节奏。'],
    en: ['One API.', 'Set it ', 'in motion', 'Begin with an image or a line of text. Guide the camera through a stone arch and let ripples catch the last light.'],
  },
}
const story = computed(() => stories[demo.value][zh.value ? 'zh' : 'en'])
let lastFlip = 0
let lastWheel = 0
let distance = 0
// One deliberate desktop gesture per section. Keep native scrolling in long or nested content.
function flipPage(event: WheelEvent) {
  const root = landing.value
  if (!root || event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX) || document.querySelector('dialog[open], [aria-modal="true"]') ||
      !window.matchMedia('(min-width:1101px) and (min-height:680px) and (pointer:fine) and (prefers-reduced-motion:no-preference)').matches) return
  const target = event.target as HTMLElement
  if (target.closest('input, textarea, select, [contenteditable], video, .ai-troupe-dock')) return
  const scrollable = target.closest('.demo-code, .demo-chat')
  const dir = Math.sign(event.deltaY)
  if (scrollable && (dir > 0 ? scrollable.scrollTop + scrollable.clientHeight < scrollable.scrollHeight - 1 : scrollable.scrollTop > 1)) return
  const now = performance.now()
  const idle = now - lastWheel > 160
  lastWheel = now
  if (lastFlip && (now - lastFlip < 550 || !idle && now - lastFlip < 1000)) {
    event.preventDefault()
    return
  }
  const top = document.querySelector('.gateway-bar')?.getBoundingClientRect().height ?? 74
  const end = Math.max(0, document.documentElement.scrollHeight - innerHeight)
  const points = Array.from(root.children, item => Math.min(end, Math.max(0, item.getBoundingClientRect().top + scrollY - top)))
  if (end - points[points.length - 1] > 48) points.push(end)
  else points[points.length - 1] = end
  const next = dir > 0 ? points.find(y => y > scrollY + 4) : points.reverse().find(y => y < scrollY - 4)
  if (next == null || Math.abs(next - scrollY) > innerHeight + 50) return
  event.preventDefault()
  if (idle || Math.sign(distance) !== dir) distance = 0
  distance += event.deltaY * (event.deltaMode === 0 ? 1 : 32)
  if (Math.abs(distance) < 28) return
  lastFlip = now
  distance = 0
  window.scrollTo({ top: next, behavior: 'smooth' })
}
onMounted(() => window.addEventListener('wheel', flipPage, { passive: false }))
onBeforeUnmount(() => window.removeEventListener('wheel', flipPage))
const downloads = ref<HTMLDialogElement>()
const systems = ['Windows x64', 'macOS Apple Silicon', 'macOS Intel']
const selected = ref(0)
const client = computed(() => clients[selected.value])
const firstTasks = {
  codex: {
    zh: ['读懂整个项目', '从项目入口开始，追踪一条请求的处理流程。'],
    en: ['Explore a repo', 'Trace a request through this project, starting at the entry point.'],
  },
  'claude-code': {
    zh: ['找出报错的原因', '看看最近的改动，解释测试为什么失败，先别改代码。'],
    en: ['Trace a failure', 'Review recent changes and explain the failing test without editing code.'],
  },
  'gemini-cli': {
    zh: ['梳理项目文档', '根据 README 和配置文件，列出本地启动步骤。'],
    en: ['Map the setup', 'Read the README and config files. List the local setup steps.'],
  },
  opencode: {
    zh: ['补齐测试用例', '找出这个模块没覆盖的边界情况，给出三个测试用例。'],
    en: ['Cover the gaps', 'Find untested edge cases in this module and suggest three tests.'],
  },
  'sdk-tools': {
    zh: ['接入流式对话', '用 Python 写一个流式对话示例，逐段打印回复。'],
    en: ['Stream a reply', 'Write a Python example that prints the answer as it streams in.'],
  },
}
const task = computed(() => firstTasks[client.value.id][zh.value ? 'zh' : 'en'])
const fields = computed(() => [
  { label: '服务地址', labelEn: 'Base URL', value: apiBase.value + (client.value.versioned ? '/v1' : '') },
  { label: '密钥环境变量', labelEn: 'Environment variable', value: client.value.env },
])

const steps = computed(() => zh.value ? [
  ['/catalog', '查看模型和价格', '比较可用分组和计费方式，记下要调用的模型 ID。'],
  ['/keys', '创建 API 密钥', '为密钥选择包含该模型的分组，将密钥保存在本机。'],
  ['/docs?page=quick-start', '发送第一条请求', '用快速开始里的示例验证连接，再到使用记录里核对这次调用的费用。'],
] : [
  ['/catalog', 'Compare models and prices', 'Choose a group and note the exact model ID.'],
  ['/keys', 'Create an API key', 'Select that group for your key and store the key locally.'],
  ['/docs?page=quick-start', 'Send your first request', 'Use your model ID in the example and check the response.'],
])
const questions = computed(() => zh.value ? [
  ['服务地址要不要加 /v1？', `Codex 使用 ${apiBase.value}/v1。Claude Code 和 Gemini CLI 使用 ${apiBase.value}。切换上方客户端即可复制对应地址。`],
  ['为什么找不到刚选的模型？', '检查模型 ID 是否与模型广场完全一致，再确认密钥绑定的分组包含该模型。'],
  ['如何确认一次调用的费用？', '在模型广场查看分组价格，调用完成后在控制台的使用记录里核对实际扣费。'],
] : [
  ['Should I include /v1?', `Use ${apiBase.value}/v1 for Codex and ${apiBase.value} for Claude Code and Gemini CLI.`],
  ['Why is the model unavailable?', 'Check the exact model ID and whether the group assigned to your key includes it.'],
  ['Where can I see the cost?', 'Compare prices in Models and check actual charges in the usage history of your console.'],
])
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
    return
  }
  // The initial navigation finishes before the app mounts. Resolve old homepage links after layout.
  const hash = window.location.hash
  if (hash && landing.value) {
    const target = document.getElementById(hash.slice(1))
    if (!target || !landing.value.contains(target)) return
    await document.fonts.ready
    requestAnimationFrame(() => {
      if (!target.isConnected || location.hash !== hash) return
      const header = document.querySelector('.gateway-bar')?.getBoundingClientRect().height ?? 0
      window.scrollTo({ top: target.getBoundingClientRect().top + scrollY - header, behavior: 'instant' })
    })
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

  <PublicSiteLayout v-else>
    <div ref="landing" class="sh-landing" :class="{ 'main-landing': !isSubsite }" :data-home-theme="isSubsite ? homeTheme : 'main'">
      <section v-if="!isSubsite" class="home-cover">
        <div class="home-pitch">
          <div class="home-lead">
            <p class="sh-kicker"><span class="chapter-no" aria-hidden="true">01</span>{{ zh ? '多模型 API 网关' : 'Multi-model API gateway' }}</p>
            <h1 :key="`${locale}-${demo}`" :class="{ 'home-en': !zh }">
              <span>{{ story[0] }}</span>
              <span>{{ story[1] }}<span class="home-ink">{{ story[2] }}<svg aria-hidden="true" viewBox="0 0 256 14" preserveAspectRatio="none"><path d="M2 11Q84 0 169 4T254 9Q148 3 2 13Z" /></svg></span><em>{{ zh ? '。' : '.' }}</em></span>
            </h1>
            <p :key="demo" class="sh-lead" :lang="zh ? 'zh' : 'en'">{{ story[3] }}</p>
            <div class="sh-cta-row">
              <RouterLink class="oh-site-button" to="/keys">{{ zh ? (isAuthenticated ? '管理 API 密钥' : '创建 API 密钥') : 'API keys' }}<ArrowRight :size="17" /></RouterLink>
              <RouterLink to="/catalog">{{ zh ? '模型与价格' : 'Models & pricing' }}<ArrowUpRight :size="16" /></RouterLink>
            </div>
            <div class="home-endpoint"><code>{{ apiBase }}/v1</code><PublicCopy compact label="Base URL" :value="apiBase + '/v1'" /></div>
          </div>
          <PublicStreamDemo :zh="zh" :api-base="apiBase" @select="demo = $event" />
        </div>
        <div class="home-providers">
          <RouterLink class="provider-track" to="/catalog" draggable="false" :aria-label="zh ? '浏览全部模型' : 'View all models'">
            <div v-for="copy in 2" :key="copy" class="provider-group" :class="{ paused: marqueePaused }" :aria-hidden="copy === 2">
              <HomeProviderMarks :copy="copy" />
            </div>
          </RouterLink>
          <button type="button" :aria-label="marqueePaused ? (zh ? '继续滚动模型' : 'Resume model carousel') : (zh ? '暂停滚动模型' : 'Pause model carousel')" @click="marqueePaused = !marqueePaused">
            <Play v-if="marqueePaused" :size="15" /><Pause v-else :size="15" />
          </button>
        </div>
        <button type="button" class="home-next" @click="workbench?.scrollIntoView({ behavior: 'auto' })">{{ zh ? '向下滚动' : 'Scroll to explore' }} <ArrowDown :size="14" /></button>
      </section>
      <div id="tools" ref="workbench" class="sh-stage">
        <section v-if="isSubsite" class="sh-intro" :lang="zh ? 'zh' : 'en'">
          <p class="sh-kicker">{{ brandName }} · {{ zh ? '多模型 API' : 'Multi-model API' }}</p>
          <h1 :key="client.id">
            <template v-if="zh">用 {{ client.name }}，<br><em>{{ task[0] }}。</em></template>
            <template v-else>{{ task[0] }}<br><em>with {{ client.id === 'sdk-tools' ? 'an SDK' : client.name }}.</em></template>
          </h1>
          <p class="sh-lead">{{ brandSubtitle }}</p>
          <div :key="`${client.id}-${locale}`" class="sh-task">
            <div><small>{{ zh ? '接入后试试这句' : 'Your first prompt' }}</small><p>{{ task[1] }}</p></div>
            <PublicCopy compact :value="task[1]" :label="zh ? '示例提示词' : 'sample prompt'" />
          </div>
          <div class="sh-cta-row">
            <RouterLink class="sh-btn sh-btn-primary sh-btn-lg" to="/keys">{{ zh ? (isAuthenticated ? '管理 API 密钥' : '创建 API 密钥') : 'API keys' }} <ArrowRight :size="17" /></RouterLink>
            <RouterLink class="sh-btn sh-btn-secondary sh-btn-lg" to="/docs"><BookOpen :size="16" />{{ zh ? '接入文档' : 'Docs' }}</RouterLink>
          </div>
          <RouterLink class="sh-browse" to="/catalog">
            <ModelIcon v-for="id in ['gpt','claude','gemini','deepseek','grok']" :key="id" :model="id" size="21px" aria-hidden="true" />
            <span>{{ zh ? '浏览模型与价格' : 'Models and pricing' }}</span><ArrowUpRight :size="14" />
          </RouterLink>
        </section>
        <section v-else class="home-assistant">
          <p class="sh-kicker"><span class="chapter-no" aria-hidden="true">02</span>{{ zh ? '桌面助手' : 'Desktop app' }}</p>
          <h2>{{ zh ? '换个模型，' : 'Switch models.' }}<br>{{ zh ? '保留你的工作流。' : 'Keep your tools.' }}</h2>
          <p class="sh-lead">{{ zh ? '从 Codex 到 Claude Code，桌面助手会为选中的客户端写入服务地址和密钥。原有配置先在本机备份，想切回去时随时还原。' : 'Pick your clients to configure their endpoints and keys. Restore the original settings from a local backup at any time.' }}</p>
          <div class="sh-cta-row">
            <button type="button" class="oh-site-button" aria-haspopup="dialog" @click="downloads?.showModal()"><Download :size="16" />{{ zh ? '下载桌面助手' : 'Download app' }}</button>
            <RouterLink to="/docs?page=ohlao-assistant">{{ zh ? '安装指南' : 'Install guide' }}<ArrowUpRight :size="16" /></RouterLink>
          </div>
          <dialog ref="downloads" class="home-downloads" aria-labelledby="download-title" @click.self="downloads?.close()">
            <div><header><h3 id="download-title">{{ zh ? '选择系统版本' : 'Choose your platform' }}</h3><button type="button" :aria-label="zh ? '关闭' : 'Close'" @click="downloads?.close()"><X :size="18" /></button></header>
              <a v-for="(dl, i) in assistantDownloads.filter(item => item.filename.endsWith('.zip'))" :key="dl.href" :href="dl.href" :download="dl.filename">{{ systems[i] }}<small>ZIP</small><Download :size="16" /></a>
            </div>
          </dialog>
        </section>
        <section class="sh-bench" :aria-label="zh ? '接入工作台' : 'Client setup'">
          <header><h2>{{ zh ? '接入工作台' : 'Client setup' }}</h2><RouterLink to="/docs?page=client-tools"><BookOpen :size="15" />{{ zh ? '完整教程' : 'All guides' }}<ArrowUpRight :size="14" /></RouterLink></header>
          <div class="sh-client-tabs" role="group" :aria-label="zh ? '选择客户端' : 'Choose a client'">
            <button v-for="(option, i) in clients" :key="option.id" :aria-pressed="selected === i" type="button" @click="selected = i">
              <ModelIcon v-if="option.icon" :model="option.icon" size="17px" aria-hidden="true" />
              <SquareTerminal v-else-if="option.id === 'opencode'" :size="16" /><Braces v-else :size="16" />{{ option.name }}
            </button>
          </div>
          <div :key="client.id" class="sh-settings">
            <h3>{{ zh ? client.title : client.name }} <small>{{ client.protocol }}</small></h3>
            <!-- Let the longest localized hint reserve space at the current width. -->
            <p class="sh-hints">
              <span v-for="(option, i) in clients" :key="option.id" :aria-hidden="i !== selected">{{ zh ? option.hint : instructions[i] }}</span>
            </p>
            <div v-for="field in fields" :key="field.label" class="sh-field">
              <strong>{{ zh ? field.label : field.labelEn }} <span v-if="zh">{{ field.labelEn }}</span></strong>
              <div><code>{{ field.value }}</code><PublicCopy :value="field.value" :label="zh ? field.label : field.labelEn" /></div>
            </div>
          </div>
          <footer><span><ShieldCheck :size="16" />{{ zh ? '请将密钥保存在本机。' : 'Store your key locally.' }}</span><RouterLink :to="'/docs?page=' + client.id">{{ client.name }} {{ zh ? '接入指南' : 'guide' }}<ArrowRight :size="15" /></RouterLink></footer>
        </section>
      </div>
      <PublicHomeChapters v-if="!isSubsite" :zh="zh" :authenticated="isAuthenticated" />
      <section v-else class="sh-steps">
        <div><p class="sh-kicker">{{ zh ? '第一次调用' : 'Your first request' }}</p>
          <h2>{{ zh ? '在终端里，收到第一条回复。' : 'See the first reply in your terminal.' }}</h2>
          <a class="sh-browse" href="#answers">{{ zh ? '接入时遇到问题？' : 'Need help?' }} <ArrowDown :size="15" /></a>
        </div>
        <div class="sh-path">
          <RouterLink v-for="([path,title,hint],index) in steps" :key="path" :to="path"><small>0{{ index + 1 }}</small><div><h3>{{ title }}</h3><p>{{ hint }}</p></div><ArrowUpRight :size="20" /></RouterLink>
        </div>
      </section>
      <section v-if="isSubsite" id="answers" class="sh-steps sh-answers">
        <h2>{{ zh ? '接入问答' : 'Connection FAQ' }}</h2>
        <div><details v-for="[title,answer] in questions" :key="title"><summary>{{ title }}<Plus :size="18" /></summary><p>{{ answer }}</p></details></div>
      </section>
    </div>
  </PublicSiteLayout>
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
.sh-landing {--inset:max(calc((100% - 1296px)/2),4vw);--sh-radius-panel:18px;--sh-radius-control:9px}
.sh-landing .sh-stage {background:radial-gradient(ellipse at 34% 81%,#f9a64b23,transparent 51%)}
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
.sh-intro .sh-cta-row {margin:26px 0 30px;gap:14px}
.sh-intro:lang(en) h1 {font-size:clamp(32px,3.4vw,52px)}
.sh-task {display:flex;align-items:center;gap:12px;max-width:32em;margin-top:22px;padding-left:16px;border-left:2px solid color-mix(in srgb,var(--sh-accent) 55%,transparent);font-size:15px;line-height:1.65}
.sh-task small {display:block;color:var(--sh-accent);font-weight:550;margin-bottom:3px}
.sh-task p {-webkit-user-select:text;user-select:text}
.sh-intro:lang(en) .sh-task p {min-height:2lh}
@media(max-width:1199px){.sh-task p {min-height:2lh}}
@media(min-width:481px) and (max-width:960px){.sh-intro:lang(zh) .sh-task p {min-height:1lh}}
@media(prefers-reduced-motion:no-preference) {
  .sh-task,.sh-settings,.sh-intro h1 {animation:sh-reveal .36s cubic-bezier(.18,.8,.21,1) both}
  .sh-client-tabs button,.sh-answers svg {transition:color .22s,transform .22s,border-color .22s}
  .sh-client-tabs button:active {transform:scale(.97)}
  .sh-path a svg,.sh-browse svg:last-child {transition:transform .24s ease}
  .sh-path a:is(:hover,:focus-visible) svg,.sh-browse:is(:hover,:focus-visible) svg:last-child {transform:translate(2px,-2px)}
}
@keyframes sh-reveal {from {opacity:0;transform:translateY(6px)}}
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
.sh-settings .sh-hints {display:grid;margin:10px 0 22px;font-size:15px;line-height:1.86;color:var(--sh-muted);overflow-wrap:anywhere}
.sh-hints span {grid-area:1/1}
.sh-hints [aria-hidden=true] {visibility:hidden}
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
  .sh-task {font-size:14px;text-align:left;max-width:min(31em,100%);margin:18px auto 0;padding-left:12px;justify-content:space-between;gap:4px}
  .sh-intro:lang(en) h1 {font-size:clamp(27px,6.8vw,46px)}
  .sh-intro h1 {font-size:clamp(min(8.7vw,33px),7vw,48px);margin:12px 0}
  .sh-bench {width:min(100%,640px)}
  .sh-browse,.sh-intro .sh-lead {margin:auto}
  .sh-intro .sh-cta-row {justify-content:center;margin:20px 0}
  .sh-kicker {justify-content:center}
  .sh-kicker:before {display:none}
  .sh-landing .sh-stage:before {background-size:max(100%,860px) auto!important}
}
@media(max-width:780px) {
  .sh-bench {padding:19px 16px}
  .sh-stage {padding-top:32px;gap:25px}
  .sh-kicker,.sh-browse {font-size:12px}
  .sh-intro .sh-lead {font-size:14px;line-height:1.8;max-width:19em}
  .sh-intro .sh-btn {font-size:13px;min-height:43px;padding-inline:15px;gap:7px}
  .sh-intro .sh-cta-row {gap:9px;margin:18px 0}
  .sh-bench h2 {font-size:18px}
  .sh-client-tabs {margin:6px 0 17px;gap:20px;scrollbar-width:none}
  .sh-settings h3 {font-size:16px}
  .sh-settings .sh-hints,.sh-field code {font-size:13px}
  .sh-field>div {padding-left:10px}
  .sh-bench footer {margin-top:18px;padding-top:16px}
  .sh-bench footer,.sh-bench footer a {font-size:12px}
}
@media(max-width:420px) {
  .sh-header .sh-btn-ghost.is-login {display:none}
  .sh-bench footer {align-items:flex-start;flex-direction:column}
  .sh-field>div {min-height:54px;padding-inline:10px 6px}
}
@media(max-width:360px) {
  .sh-intro:lang(en) .sh-task p {min-height:3lh}
  .sh-field>div {min-height:58px}
}
@media(prefers-reduced-motion:reduce) {.sh-btn,.sh-nav-link {transition:none}.sh-btn-primary:hover {transform:none}}
.sh-landing .sh-intro .sh-lead {text-wrap:balance}
:global(html:is(.dark,[data-theme=dark]) .sh-landing .model-icon path[fill="#000000"]) {fill:currentColor}
@media(max-width:780px) {
  .sh-intro .sh-lead {max-width:100%}
  .sh-client-tabs {flex-wrap:wrap;justify-content:flex-start;gap:0 15px}
  .sh-client-tabs button {font-size:12px;padding:10px 0}
}
.sh-steps {padding:clamp(48px,6vw,96px) var(--inset);display:grid;grid-template-columns:.91fr 1fr;gap:4vw;border-top:1px solid var(--sh-border);scroll-margin-top:75px}
.sh-steps h2 {max-width:8.4em;text-wrap:balance;font:500 clamp(32px,3vw,48px)/1.4 var(--ql-serif);margin:12px 0 22px;letter-spacing:-.04em}
.sh-path a,.sh-answers summary {display:flex;gap:20px;align-items:center;cursor:pointer;font-size:18px;font-weight:520;padding:24px 0}
.sh-path a+ a,.sh-answers details+details {border-top:1px solid var(--sh-border)}
.sh-path a:hover,.sh-answers summary:hover,.sh-path small {color:var(--sh-accent)}
.sh-path small {font:italic 22px var(--ql-serif)}
.sh-path p,.sh-answers details p {font-size:15px;font-weight:400;line-height:1.9;margin-top:7px;color:var(--sh-muted);overflow-wrap:anywhere}
.sh-path svg,.sh-answers svg {flex:none;margin-left:auto}
.sh-answers summary {list-style:none}.sh-answers summary::-webkit-details-marker {display:none}
.sh-answers details[open] svg {transform:rotate(45deg)}.sh-answers details p {margin:0 0 24px}
@media(max-width:900px){.sh-steps {grid-template-columns:100%;gap:12px}.sh-steps h2{margin:8px 0 12px}.sh-steps .sh-kicker {justify-content:flex-start}.sh-steps .sh-browse{margin:0}.sh-path a,.sh-answers summary{font-size:16px;gap:12px}}
</style>
