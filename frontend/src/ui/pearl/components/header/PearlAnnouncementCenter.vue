<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Bell, CheckCheck, ChevronRight, LoaderCircle, Pause, Play, RefreshCw, X } from '@lucide/vue'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { useAnnouncementStore } from '@/stores/announcements'
import PearlTooltip from '@/ui/pearl/components/primitives/PearlTooltip.vue'
import { useAuthStore } from '@/stores/auth'
import type { UserAnnouncement } from '@/types'
import '@/styles/announcement-markdown.css'

const props = withDefaults(defineProps<{ variant?: 'header' | 'card' }>(), { variant: 'header' })
const { locale } = useI18n()
const authStore = useAuthStore()
const announcementStore = useAnnouncementStore()
const root = ref<HTMLElement | null>(null)
const route = useRoute()
const open = ref(false)
const selectedId = ref<number | null>(null)
const currentIndex = ref(0)
const hovered = ref(false)
const focused = ref(false)
const manuallyPaused = ref(false)
const reducedMotion = ref(false)
const visible = ref(true)
const mounted = ref(false)
const bulkBusy = ref(false)
const bulkError = ref(false)
const readingIds = ref(new Set<number>())
const readErrors = ref(new Set<number>())
const manualAnnouncement = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
let motionQuery: MediaQueryList | undefined
let returnFocus: HTMLElement | null = null
watch(() => route.fullPath, () => { open.value = false; returnFocus = null })
let viewGeneration = 0

const copy = computed(() => locale.value.startsWith('zh') ? {
  title: '公告', latest: '最新', next: '下一条公告', close: '关闭公告', back: '全部公告',
  allRead: '全部已读', readDone: '已读完全部公告', unread: '未读', read: '已读',
  loading: '正在加载公告…', empty: '暂无公告', unknown: '公告暂未获取', loadError: '公告加载失败', retry: '重试',
  markError: '已读状态未保存，请重试', bulkError: '部分公告未能标记已读，请重试',
  saving: '正在保存已读状态…', saved: '已标记已读', reading: '阅读后标记已读',
  manual: '减少动态 · 手动切换', resume: '恢复自动轮播', pause: '暂停自动轮播', refresh: '刷新公告',
} : {
  title: 'Announcements', latest: 'Latest', next: 'Next announcement', close: 'Close announcements', back: 'All announcements',
  allRead: 'Mark all read', readDone: 'All caught up', unread: 'Unread', read: 'Read',
  loading: 'Loading announcements…', empty: 'No announcements', unknown: 'Announcements not loaded', loadError: 'Could not load announcements', retry: 'Retry',
  markError: 'Read status was not saved. Please retry.', bulkError: 'Some announcements could not be marked as read. Please retry.',
  saving: 'Saving read status…', saved: 'Marked as read', reading: 'Opening marks as read',
  manual: 'Reduced motion · manual', resume: 'Resume rotation', pause: 'Pause rotation', refresh: 'Refresh announcements',
})
const announcements = computed(() => announcementStore.announcements)
const unreadCount = computed(() => announcementStore.unreadCount)
const loading = computed(() => announcementStore.loading)
const loadError = computed(() => announcementStore.error)
const hasLoaded = computed(() => announcementStore.loaded)
const current = computed(() => announcements.value[currentIndex.value])
const selected = computed(() => announcements.value.find(item => item.id === selectedId.value))
type MarkdownRenderer = {
  parse: (src: string, options?: { breaks?: boolean; gfm?: boolean }) => string
  sanitize: (dirty: string) => string
}
const markdownRenderer = shallowRef<MarkdownRenderer | null>(null)
let rendererPromise: Promise<MarkdownRenderer> | null = null
function ensureMarkdownRenderer(): Promise<MarkdownRenderer> {
  if (markdownRenderer.value) return Promise.resolve(markdownRenderer.value)
  if (!rendererPromise) {
    rendererPromise = Promise.all([import('marked'), import('dompurify')]).then(([markedMod, purifyMod]) => {
      const purify = (purifyMod as { default?: typeof import('dompurify').default }).default ?? (purifyMod as unknown as typeof import('dompurify').default)
      const renderer: MarkdownRenderer = {
        parse: (src, opts) => markedMod.marked.parse(src, opts) as string,
        sanitize: (dirty) => purify.sanitize(dirty),
      }
      markdownRenderer.value = renderer
      return renderer
    })
  }
  return rendererPromise
}
watch(() => selected.value?.id, (id) => {
  if (id != null) void ensureMarkdownRenderer()
}, { immediate: true })
const renderedContent = computed(() => {
  const content = selected.value?.content
  if (!content || !markdownRenderer.value) return ''
  return markdownRenderer.value.sanitize(markdownRenderer.value.parse(content, { breaks: true, gfm: true }))
})
const unreadLabel = computed(() => !hasLoaded.value ? (loading.value ? copy.value.loading : copy.value.unknown) : locale.value.startsWith('zh') ? `${unreadCount.value} 条未读` : `${unreadCount.value} unread`)
const canRotate = computed(() => props.variant === 'header' && mounted.value && announcements.value.length > 1 && visible.value && !hovered.value && !focused.value && !open.value && !manuallyPaused.value && !reducedMotion.value)

function formatDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale.value.startsWith('zh') ? 'zh-CN' : 'en-US', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date)
}

function schedule() {
  clearTimeout(timer)
  if (!canRotate.value) return
  timer = setTimeout(() => {
    if (canRotate.value) advance(1, false)
  }, 6000)
}

function advance(step: number, manual = true) {
  if (!announcements.value.length) return
  currentIndex.value = (currentIndex.value + step + announcements.value.length) % announcements.value.length
  if (manual) manualAnnouncement.value = current.value?.title ?? ''
  schedule()
}

async function markRead(id: number) {
  if (readingIds.value.has(id)) return
  const userId = authStore.user?.id
  const generation = viewGeneration
  readingIds.value.add(id)
  readErrors.value.delete(id)
  try {
    const saved = await announcementStore.markAsRead(id)
    if (generation === viewGeneration && authStore.user?.id === userId && !saved) readErrors.value.add(id)
  } catch {
    if (generation === viewGeneration && authStore.user?.id === userId) readErrors.value.add(id)
  } finally {
    if (generation === viewGeneration) readingIds.value.delete(id)
  }
}

function read(item: UserAnnouncement, event?: MouseEvent) {
  if (!open.value && event?.currentTarget instanceof HTMLElement) returnFocus = event.currentTarget
  selectedId.value = item.id
  open.value = true
  if (!item.read_at) void markRead(item.id)
}

async function markAllRead() {
  if (bulkBusy.value || readingIds.value.size) return
  const userId = authStore.user?.id
  const generation = viewGeneration
  bulkBusy.value = true
  bulkError.value = false
  try {
    await announcementStore.markAllAsRead()
    if (generation === viewGeneration && authStore.user?.id === userId) readErrors.value.clear()
  } catch {
    if (generation === viewGeneration && authStore.user?.id === userId) bulkError.value = true
  } finally {
    if (generation === viewGeneration) bulkBusy.value = false
  }
}

function refresh() { void announcementStore.fetchAnnouncements(true) }
function focusOut(event: FocusEvent) { if (!root.value?.contains(event.relatedTarget as Node | null)) focused.value = false }
function updateMotion() { reducedMotion.value = motionQuery?.matches ?? false }
function visibilityChanged() { visible.value = !document.hidden }
function tickerKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  advance(event.key === 'ArrowRight' ? 1 : -1)
}
function restoreFocus(event: Event) {
  if (returnFocus?.isConnected) {
    event.preventDefault()
    returnFocus.focus({ preventScroll: true })
  }
  returnFocus = null
}

watch(canRotate, schedule, { flush: 'sync' })
watch(() => announcements.value.length, length => {
  if (currentIndex.value >= length) currentIndex.value = 0
  schedule()
})
watch(() => authStore.user?.id, userId => {
  viewGeneration++
  open.value = false
  selectedId.value = null
  currentIndex.value = 0
  readErrors.value.clear()
  readingIds.value.clear()
  bulkError.value = false
  bulkBusy.value = false
  if (userId) void announcementStore.fetchAnnouncements()
}, { immediate: true, flush: 'sync' })
onMounted(() => {
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  updateMotion()
  visibilityChanged()
  motionQuery.addEventListener('change', updateMotion)
  document.addEventListener('visibilitychange', visibilityChanged)
  mounted.value = true
})
onBeforeUnmount(() => {
  viewGeneration++
  mounted.value = false
  clearTimeout(timer)
  motionQuery?.removeEventListener('change', updateMotion)
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <div v-if="authStore.user" ref="root" class="pearl-ann-center" :class="{ 'is-card': variant === 'card' }" @mouseenter="hovered = true" @mouseleave="hovered = false" @focusin="focused = true" @focusout="focusOut">
    <div v-if="variant === 'header' && current" class="pearl-ann-ticker" @keydown="tickerKey">
      <PearlTooltip :text="current.title" side="bottom">
        <button type="button" class="pearl-ann-ticker-read" :aria-label="`${copy.title}：${current.title}`" @click="read(current, $event)">
          <span class="pearl-ann-kicker">{{ copy.latest }}</span><span :key="current.id" class="pearl-ann-ticker-title">{{ current.title }}</span>
        </button>
      </PearlTooltip>
      <PearlTooltip v-if="announcements.length > 1" :text="copy.next" side="bottom">
        <button type="button" class="pearl-ann-next" :aria-label="copy.next" @click="advance(1)"><ChevronRight :size="13" /></button>
      </PearlTooltip>
    </div>
    <PopoverRoot v-model:open="open">
      <PopoverAnchor v-if="variant === 'card'" as-child>
        <section class="pearl-ann-card" :aria-label="copy.title">
          <header class="pearl-ann-card-heading"><h2><Bell :size="15" />{{ copy.title }}<span v-if="unreadCount" class="pearl-ann-unread">{{ unreadCount > 99 ? '99+' : unreadCount }}</span></h2><button type="button" class="pearl-ann-icon-button" :disabled="loading" :aria-label="copy.refresh" @click="refresh"><RefreshCw :size="14" :class="{ 'pearl-ann-spin': loading }" /></button></header>
          <div v-if="loadError" class="pearl-ann-error" role="alert"><span>{{ copy.loadError }}</span><button type="button" :disabled="loading" @click="refresh">{{ copy.retry }}</button></div>
          <div v-if="loading && !announcements.length" class="pearl-ann-empty" role="status"><LoaderCircle :size="16" class="pearl-ann-spin" />{{ copy.loading }}</div>
          <div v-else-if="!announcements.length && !loadError" class="pearl-ann-empty">{{ hasLoaded ? copy.empty : copy.unknown }}</div>
          <div v-else class="pearl-ann-card-list"><button v-for="item in announcements.slice(0, 3)" :key="item.id" type="button" class="pearl-ann-list-item" :aria-label="`${item.read_at ? copy.read : copy.unread}：${item.title}`" @click="read(item, $event)"><span class="pearl-ann-read-dot" :class="{ 'is-read': item.read_at }" /><span><strong>{{ item.title }}</strong><time class="pearl-ann-meta" :datetime="item.created_at">{{ formatDate(item.created_at) }}</time></span><ChevronRight :size="13" /></button></div>
          <button v-if="announcements.length" type="button" class="pearl-ann-card-all" @click="selectedId = null; returnFocus = $event.currentTarget as HTMLElement; open = true">{{ copy.back }}<ChevronRight :size="13" /></button>
        </section>
      </PopoverAnchor>
      <PopoverTrigger v-else class="pearl-ann-trigger" :aria-label="`${copy.title}，${unreadLabel}`" @click="selectedId = null; returnFocus = null">
        <Bell :size="16" aria-hidden="true" /><span class="pearl-ann-trigger-label">{{ copy.title }}</span><span v-if="unreadCount" class="pearl-ann-unread" aria-hidden="true">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="pearl-ui pearl-ann-popover" align="end" :side-offset="10" :collision-padding="12" :aria-label="selected ? `${copy.title}：${selected.title}` : copy.title" @close-auto-focus="restoreFocus">
          <div class="pearl-ann-heading"><strong>{{ copy.title }}</strong><div><button type="button" class="pearl-ann-icon-button" :disabled="loading" :aria-label="copy.refresh" @click="refresh"><RefreshCw :size="14" :class="{ 'pearl-ann-spin': loading }" /></button><button type="button" class="pearl-ann-icon-button" :aria-label="copy.close" @click="open = false"><X :size="16" /></button></div></div>
          <div v-if="loadError" class="pearl-ann-error" role="alert"><span>{{ copy.loadError }}</span><button type="button" :disabled="loading" @click="refresh">{{ copy.retry }}</button></div>
          <template v-if="selected">
            <button type="button" class="pearl-ann-back" @click="selectedId = null"><ArrowLeft :size="13" />{{ copy.back }}</button>
            <article class="pearl-ann-detail"><time class="pearl-ann-meta" :datetime="selected.created_at">{{ formatDate(selected.created_at) }}</time><h2>{{ selected.title }}</h2><div class="pearl-ann-markdown" v-html="renderedContent" /></article>
            <div v-if="readingIds.has(selected.id)" class="pearl-ann-read-state" role="status"><LoaderCircle :size="13" class="pearl-ann-spin" />{{ copy.saving }}</div>
            <div v-else-if="readErrors.has(selected.id) && !selected.read_at" class="pearl-ann-error" role="alert"><span>{{ copy.markError }}</span><button type="button" @click="markRead(selected.id)">{{ copy.retry }}</button></div>
            <div v-else-if="selected.read_at" class="pearl-ann-read-state"><CheckCheck :size="13" />{{ copy.saved }}</div>
          </template>
          <template v-else>
            <div class="pearl-ann-list-toolbar"><span aria-live="polite">{{ hasLoaded && !unreadCount ? copy.readDone : unreadLabel }}</span><button type="button" :disabled="!unreadCount || bulkBusy || readingIds.size > 0" @click="markAllRead"><LoaderCircle v-if="bulkBusy" :size="13" class="pearl-ann-spin" /><CheckCheck v-else :size="13" />{{ copy.allRead }}</button></div>
            <div v-if="bulkError" class="pearl-ann-error" role="alert"><span>{{ copy.bulkError }}</span><button type="button" :disabled="bulkBusy" @click="markAllRead">{{ copy.retry }}</button></div>
            <div v-if="loading && !announcements.length" class="pearl-ann-empty" role="status"><LoaderCircle :size="18" class="pearl-ann-spin" />{{ copy.loading }}</div>
            <div v-else-if="!announcements.length && !loadError" class="pearl-ann-empty">{{ hasLoaded ? copy.empty : copy.unknown }}</div>
            <div v-else class="pearl-ann-list"><button v-for="item in announcements" :key="item.id" type="button" class="pearl-ann-list-item" :aria-label="`${item.read_at ? copy.read : copy.unread}：${item.title}`" @click="read(item)"><span class="pearl-ann-read-dot" :class="{ 'is-read': item.read_at }" /><span><strong>{{ item.title }}</strong><time class="pearl-ann-meta" :datetime="item.created_at">{{ formatDate(item.created_at) }}</time></span><ChevronRight :size="14" /></button></div>
          </template>
          <div class="pearl-ann-footer"><button v-if="variant === 'header' && announcements.length > 1" type="button" :disabled="reducedMotion" :aria-pressed="manuallyPaused || reducedMotion" @click="manuallyPaused = !manuallyPaused"><Play v-if="manuallyPaused && !reducedMotion" :size="12" /><Pause v-else :size="12" />{{ reducedMotion ? copy.manual : manuallyPaused ? copy.resume : copy.pause }}</button><span>{{ copy.reading }}</span></div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <span class="pearl-ann-sr-only" role="status">{{ manualAnnouncement }}</span>
  </div>
</template>

<style>
.pearl-ann-center.is-card{display:block;container-type:normal}.pearl-ann-card{min-width:0;padding:16px;border:1px solid var(--border);border-radius:13px;background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight)}.pearl-ann-card-heading,.pearl-ann-card-heading h2{display:flex;align-items:center;gap:8px}.pearl-ann-card-heading{justify-content:space-between}.pearl-ann-card-heading h2{font-size:13px;font-weight:600}.pearl-ann-card-heading h2>svg{color:var(--muted)}.pearl-ann-card-list{margin-top:10px}.pearl-ann-card-list .pearl-ann-list-item{padding:10px 0;border-radius:4px}.pearl-ann-card-list .pearl-ann-list-item strong{white-space:normal;overflow-wrap:anywhere;line-height:1.6}.pearl-ann-card-all{display:flex;align-items:center;gap:4px;margin-top:8px;font-size:12.5px;color:var(--accent)}
.pearl-ann-center{display:flex;align-items:center;gap:9px;min-width:0;container-type:inline-size;container-name:pearl-ann-center}
.pearl-ann-ticker{display:flex;align-items:center;min-width:0;flex:1;height:2rem;border:1px solid var(--border,#dfe3e7);border-radius:7px;background:var(--surface,#fff);box-shadow:inset 0 1px 0 var(--glass-highlight,#ffffff80);overflow:hidden}
.pearl-ann-ticker-read{display:flex;align-items:center;gap:8px;flex:1;min-width:0;height:100%;padding:0 9px;background:none;border:0;text-align:left;color:var(--muted,#667085);font-size:.6875rem}
.pearl-ann-kicker{font-size:.5625rem;color:var(--accent,#527f71);flex:none}
.pearl-ann-ticker-title{display:block;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;animation:pearl-ann-ticker-in 260ms cubic-bezier(.16,1,.3,1)}
.pearl-ann-next{display:grid;place-items:center;width:25px;height:25px;flex:none;margin-right:2px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--muted,#667085)}
.pearl-ann-next:hover{background:var(--surface-soft,#f4f6f5)}
.pearl-ann-trigger{display:flex;align-items:center;gap:6px;height:2rem;padding:0 7px;border:0;border-radius:7px;background:transparent;color:var(--muted,#667085);font-size:.6875rem;flex:none;white-space:nowrap}
.pearl-ann-trigger>svg{flex:none}.pearl-ann-trigger:hover,.pearl-ann-trigger[data-state=open]{background:var(--surface-soft,#f4f6f5);color:var(--text,#25292b)}
.pearl-ann-unread{display:grid;place-items:center;min-width:16px;height:16px;padding:0 4px;border-radius:5px;font-size:.5625rem;line-height:1;font-variant-numeric:tabular-nums;background:var(--accent-soft,#e5f0eb);color:var(--accent,#527f71)}
.pearl-ann-popover{box-sizing:border-box;width:min(370px,calc(100vw - 24px));max-height:min(520px,var(--reka-popover-content-available-height,calc(100dvh - 32px)));overflow-y:auto;overscroll-behavior:contain;background:var(--surface,#fff);color:var(--text,#25292b);border:1px solid var(--border,#dfe3e7);border-radius:min(var(--radius-overlay,16px),20px);box-shadow:0 14px 40px #0000001c;padding:17px;z-index:110;animation:pearl-ann-popover-in 140ms ease-out}
.pearl-ann-heading{display:flex;align-items:center;justify-content:space-between;gap:14px}.pearl-ann-heading>strong{font-size:.875rem;font-weight:550}.pearl-ann-heading>div{display:flex;align-items:center;gap:4px}
.pearl-ann-icon-button{display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:5px;background:none;padding:0;color:var(--muted,#667085)}.pearl-ann-icon-button:hover{background:var(--surface-soft,#f4f6f5)}
.pearl-ann-list-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 0 9px;font-size:.625rem;color:var(--muted,#667085)}
.pearl-ann-list-toolbar button,.pearl-ann-back,.pearl-ann-footer button{display:flex;align-items:center;gap:5px;border:0;background:none;padding:0;color:var(--muted,#667085);font-size:.625rem;line-height:1.5}
.pearl-ann-list-toolbar button:not(:disabled):hover,.pearl-ann-back:hover{color:var(--accent,#527f71)}
.pearl-ann-list{display:grid}.pearl-ann-list-item{display:flex;align-items:flex-start;gap:9px;width:100%;text-align:left;padding:14px 2px;background:none;border:0;border-top:1px solid var(--border,#dfe3e7);color:var(--text,#25292b);min-width:0}
.pearl-ann-list-item>span:nth-child(2){min-width:0;flex:1}.pearl-ann-list-item>svg{flex:none;margin-top:2px;color:var(--muted,#667085)}.pearl-ann-list-item strong{display:block;font-size:.75rem;font-weight:500;line-height:1.6;overflow-wrap:anywhere}.pearl-ann-list-item:hover strong{color:var(--accent,#527f71)}
.pearl-ann-read-dot{flex:none;width:5px;height:5px;border-radius:50%;background:var(--accent,#527f71);margin-top:7px}.pearl-ann-read-dot.is-read{background:var(--border,#dfe3e7)}
.pearl-ann-meta{display:block;font-size:.625rem;color:var(--muted,#667085);line-height:1.5;margin-top:7px}.pearl-ann-back{margin:15px 0 17px}
.pearl-ann-detail h2{font-size:1.0625rem;font-weight:500;line-height:1.6;letter-spacing:-.2px;margin:8px 0 15px;overflow-wrap:anywhere}
.pearl-ann-markdown{font-size:.75rem;line-height:1.9;overflow-wrap:anywhere}.pearl-ann-markdown p,.pearl-ann-markdown ul,.pearl-ann-markdown ol{margin:0 0 12px}.pearl-ann-markdown ul,.pearl-ann-markdown ol{padding-left:1.4em}.pearl-ann-markdown ul{list-style:disc}.pearl-ann-markdown ol{list-style:decimal}.pearl-ann-markdown a{color:var(--accent,#527f71);text-decoration:underline;text-underline-offset:3px}.pearl-ann-markdown img{max-width:100%;height:auto}.pearl-ann-markdown pre{max-width:100%;overflow:auto;padding:10px;border-radius:6px;background:var(--surface-soft,#f4f6f5)}.pearl-ann-markdown table{display:block;max-width:100%;overflow:auto;border-collapse:collapse}.pearl-ann-markdown th,.pearl-ann-markdown td{padding:5px;border:1px solid var(--border,#dfe3e7)}.pearl-ann-markdown blockquote{margin:10px 0;padding-left:12px;border-left:2px solid var(--accent,#527f71)}
.pearl-ann-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:9px;border-top:1px solid var(--border,#dfe3e7);margin-top:13px;padding-top:13px}.pearl-ann-footer>span{font-size:.5625rem;line-height:1.5;color:var(--muted,#667085)}
.pearl-ann-error{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;padding:9px 10px;border-radius:7px;background:color-mix(in srgb,#dc4444 9%,var(--surface,#fff));color:var(--danger,#b42318);font-size:.6875rem;line-height:1.6}.pearl-ann-error span{min-width:0;overflow-wrap:anywhere}.pearl-ann-error button{flex:none;background:none;border:0;padding:3px;color:inherit;text-decoration:underline;font-size:inherit}
.pearl-ann-empty{display:flex;align-items:center;justify-content:center;gap:8px;min-height:96px;color:var(--muted,#667085);font-size:.75rem}.pearl-ann-read-state{display:flex;align-items:center;gap:6px;margin-top:16px;color:var(--muted,#667085);font-size:.625rem}
.pearl-ann-sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.pearl-ann-center button:focus-visible,.pearl-ann-popover button:focus-visible,.pearl-ann-popover a:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent,#527f71) 34%,transparent)}.pearl-ann-popover button:disabled{opacity:.5;cursor:default}.pearl-ann-spin{animation:pearl-ann-spin 1s linear infinite}
:root[data-ui-theme='pearl'][data-palette='liquid-glass'] .pearl-ann-ticker-read{padding-left:11px}
:root[data-ui-theme='pearl'][data-palette='liquid-glass'] .pearl-ann-next{border-radius:9999px;margin-right:4px}
@container pearl-ann-center (max-width:260px){.pearl-ann-kicker,.pearl-ann-trigger-label{display:none}.pearl-ann-trigger{padding-inline:4px;gap:4px}.pearl-ann-ticker-read{padding-inline:7px}}
@keyframes pearl-ann-ticker-in{from{opacity:.3;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
@keyframes pearl-ann-popover-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:translateY(0)}}
@keyframes pearl-ann-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.pearl-ann-ticker-title,.pearl-ann-popover,.pearl-ann-spin{animation:none}}
</style>
