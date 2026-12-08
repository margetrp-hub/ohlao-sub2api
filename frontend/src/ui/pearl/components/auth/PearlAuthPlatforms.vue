<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useDocumentVisibility, useMediaQuery } from '@vueuse/core'
import { Pause, Play } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import PlatformIcon from '@/components/common/PlatformIcon.vue'

const { locale } = useI18n()
const chinese = computed(() => locale.value.startsWith('zh'))
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const visibility = useDocumentVisibility()
const paused = ref(false)
const stopped = computed(() => paused.value || visibility.value !== 'visible')
const label = computed(() => chinese.value ? '模型平台' : 'Model platforms')
const toggleLabel = computed(() => chinese.value
  ? (paused.value ? '继续模型卡片滚动' : '暂停模型卡片滚动')
  : (paused.value ? 'Resume model cards' : 'Pause model cards'))
const platforms = ref([
  { id: 'openai', name: 'OpenAI', model: 'GPT-6.2 · Codex', glow: '#34d399' },
  { id: 'anthropic', name: 'Anthropic', model: 'Claude 4.8 / Fable 5.2', glow: '#f59e0b' },
  { id: 'gemini', name: 'Google', model: 'Gemini 4 · Flash', glow: '#60a5fa' },
  { id: 'grok', name: 'xAI', model: 'Grok 4.7 · Video 1.5', glow: '#e2e8f0' },
  { id: 'deepseek', name: 'DeepSeek', model: 'DeepSeek V4.1', glow: '#38bdf8' },
  { id: 'zhipu', name: 'Zhipu AI', model: 'GLM-5.3 · Prime', glow: '#818cf8' },
  { id: 'kimi', name: 'Moonshot', model: 'Kimi K3.1 Pro', glow: '#c084fc' },
])

const EXCLUDE_RE = /(compact|preview|ocr|tts|asr|search|fetch|auto-review|embedding|whisper|moderation|image|video|nano-banana|tiered|thinking|build-0\.|-low$|-medium$|-high$|-1017$|-0813$|-0309$|202\d{5})/i

function scoreModel(id: string): number {
  const s = id.toLowerCase()
  const m = s.match(/(?:gpt-|opus-|sonnet-|fable-|haiku-|gemini-|grok-|deepseek-v|kimi-k|glm-)(\d+)(?:[.-](\d+))?/)
  const major = m ? parseInt(m[1], 10) : 0
  const minor = m && m[2] ? parseInt(m[2], 10) : 0
  const bonus = /(opus|pro|prime|astra|sol|argon)/i.test(s) ? 8 : /(fable|sonnet)/i.test(s) ? 6 : /flash/i.test(s) ? 4 : 2
  return major * 10000 + minor * 100 + bonus
}

function formatLiveLabel(pid: string, raw: string, fallback: string): string {
  const s = raw.toLowerCase()
  if (pid === 'openai') { const m = s.match(/gpt-(\d+(?:\.\d+)?)/); return m ? `GPT-${m[1]} · Codex` : fallback }
  if (pid === 'anthropic') { const m = s.match(/claude-(opus|fable|sonnet)-(\d+)[.-](\d+)/); return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : fallback }
  if (pid === 'gemini') { const m = s.match(/gemini-(\d+(?:\.\d+)?)/); return m ? `Gemini ${m[1]} · Flash` : fallback }
  if (pid === 'grok') { const m = s.match(/grok-(\d+(?:\.\d+)?)/); return m ? `Grok ${m[1]} · Video` : fallback }
  if (pid === 'deepseek') { const m = s.match(/deepseek-v(\d+(?:\.\d+)?)/); return m ? `DeepSeek V${m[1]}` : fallback }
  if (pid === 'zhipu') { const m = s.match(/glm-(\d+(?:\.\d+)?)/); return m ? `GLM-${m[1]} · Prime` : fallback }
  if (pid === 'kimi') { const m = s.match(/kimi-k(\d+(?:\.\d+)?)/); return m ? `Kimi K${m[1]} Pro` : fallback }
  return fallback
}

onMounted(async () => {
  if (typeof fetch !== 'function') return
  try {
    const res = await fetch('/api/v1/model-plaza?timezone=Asia%2FShanghai', { headers: { Accept: 'application/json' } })
    if (!res.ok) return
    const json = await res.json()
    const groups = json?.data?.groups || json?.groups || []
    if (!Array.isArray(groups) || !groups.length) return
    const byPid = new Map<string, string[]>()
    for (const g of groups) {
      const pid = String(g?.platform || '').toLowerCase().trim()
      if (!pid) continue
      const list = byPid.get(pid) || []
      for (const m of g?.models || []) {
        const id = typeof m === 'string' ? m : m?.model || m?.id || m?.name || ''
        if (id) list.push(id)
      }
      byPid.set(pid, list)
    }
    platforms.value = platforms.value.map((p) => {
      const raw = byPid.get(p.id)
      if (!raw?.length) return p
      const filtered = raw.filter((id) => !EXCLUDE_RE.test(id))
      const pool = filtered.length ? filtered : raw
      pool.sort((a, b) => scoreModel(b) - scoreModel(a))
      return { ...p, model: formatLiveLabel(p.id, pool[0], p.model) }
    })
  } catch { /* silent fallback to built-in defaults */ }
})
</script>

<template>
  <div class="pearl-auth-platforms" :data-paused="stopped" :data-reduced="reduced">
    <div class="pearl-auth-platforms-heading">
      <span>{{ label }}</span>
      <button v-if="!reduced" type="button" :aria-label="toggleLabel" :title="toggleLabel" :aria-pressed="paused" @click="paused = !paused">
        <Play v-if="paused" :size="13" aria-hidden="true" />
        <Pause v-else :size="13" aria-hidden="true" />
      </button>
    </div>
    <div class="pearl-auth-platforms-window" :tabindex="reduced ? 0 : undefined" :aria-label="reduced ? label : undefined" :role="reduced ? 'region' : undefined">
      <div class="pearl-auth-platforms-track">
        <ul v-for="copy in (reduced ? 1 : 2)" :key="copy" :aria-label="copy === 1 ? label : undefined" :aria-hidden="copy === 2 ? true : undefined" class="pearl-auth-platforms-group">
          <li v-for="platform in platforms" :key="platform.id" class="pearl-auth-platform-card" :style="{ '--card-glow': platform.glow }">
            <span class="pearl-auth-platform-icon"><PlatformIcon :platform="platform.id" size="lg" aria-hidden="true" /></span>
            <span class="pearl-auth-platform-text"><strong>{{ platform.name }}</strong><small>{{ platform.model }}</small></span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pearl-auth-platforms{position:relative;z-index:2;min-width:0;padding-bottom:clamp(24px,3vw,42px);color:#fff}
.pearl-auth-platforms-heading{display:flex;align-items:center;justify-content:space-between;min-height:36px;margin:0 clamp(28px,4vw,64px) 12px;color:#ffffffc8;font-size:.75rem;letter-spacing:.08em}
.pearl-auth-platforms-heading button{display:grid;place-items:center;width:34px;height:34px;border:1px solid #ffffff30;border-radius:8px;background:#0e1b2680;color:#ffffffdf;backdrop-filter:blur(8px);transition:background .18s,border-color .18s,transform .18s}
.pearl-auth-platforms-heading button:hover{background:#ffffff24;border-color:#ffffff55;transform:translateY(-1px)}
.pearl-auth-platforms-heading button:focus-visible,.pearl-auth-platforms-window:focus-visible{outline:2px solid #fff;outline-offset:3px}
.pearl-auth-platforms-window{overflow:hidden;padding:6px 0;mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)}
.pearl-auth-platforms-track{display:flex;width:max-content;animation:pearl-auth-platform-drift 34s linear infinite;will-change:transform}
.pearl-auth-platforms-window:hover .pearl-auth-platforms-track{animation-play-state:paused}
.pearl-auth-platforms-group{display:flex;flex:none;gap:14px;margin:0;padding:0 14px 0 0;list-style:none}
.pearl-auth-platform-card{position:relative;display:flex;align-items:center;gap:12px;flex:0 0 auto;min-width:196px;min-height:74px;padding:13px 18px 13px 14px;border:1px solid #ffffff28;border-radius:10px;background:linear-gradient(135deg,color-mix(in srgb,var(--card-glow,#d6b879) 14%,#101c28b8),#0c151ec4);box-shadow:inset 0 1px 0 #ffffff24,0 10px 24px -14px #00000099;backdrop-filter:blur(10px);transition:border-color .2s ease,transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s ease;overflow:hidden}
.pearl-auth-platform-card::before{content:'';position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,transparent,var(--card-glow,#d6b879),transparent);opacity:.55;transition:opacity .2s ease}
.pearl-auth-platform-card:hover{border-color:color-mix(in srgb,var(--card-glow,#d6b879) 70%,#fff);transform:translateY(-3px);box-shadow:inset 0 1px 0 #ffffff38,0 14px 30px -12px color-mix(in srgb,var(--card-glow,#d6b879) 35%,#000)}
.pearl-auth-platform-card:hover::before{opacity:1}
.pearl-auth-platform-icon{display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:8px;background:color-mix(in srgb,var(--card-glow,#d6b879) 18%,#ffffff12);border:1px solid color-mix(in srgb,var(--card-glow,#d6b879) 42%,transparent);color:#fff}
.pearl-auth-platform-text{display:grid;gap:3px;min-width:0}
.pearl-auth-platform-text strong{font-size:13.5px;font-weight:700;line-height:1.2;letter-spacing:.01em;white-space:nowrap}
.pearl-auth-platform-text small{font-size:12.5px;line-height:1.25;color:#ffffffb8;white-space:nowrap}
.pearl-auth-platforms[data-paused='true'] .pearl-auth-platforms-track{animation-play-state:paused}
.pearl-auth-platforms[data-reduced='true'] .pearl-auth-platforms-window{overflow-x:auto;mask-image:none;-webkit-mask-image:none}
.pearl-auth-platforms[data-reduced='true'] .pearl-auth-platforms-track{animation:none;padding-inline:clamp(28px,4vw,64px)}
@keyframes pearl-auth-platform-drift{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}
@media(max-width:860px){.pearl-auth-platforms{display:none}}
</style>
