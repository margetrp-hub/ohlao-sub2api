<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, CheckCheck, ChevronRight, LoaderCircle, RefreshCw, X } from '@lucide/vue'
import { UiIcon } from '@ai-design-system/ui/core'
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
const bulkBusy = ref(false)
const bulkError = ref(false)
const readingIds = ref(new Set<number>())
const readErrors = ref(new Set<number>())
let returnFocus: HTMLElement | null = null
watch(() => route.fullPath, () => { open.value = false; selectedId.value = null; returnFocus = null })
let viewGeneration = 0

const copy = computed(() => locale.value.startsWith('zh') ? {
  title: '公告', centerTitle: '公告中心', close: '关闭公告', back: '全部公告',
  allRead: '全部已读', readDone: '已读完全部公告', unread: '未读', read: '已读',
  loading: '正在加载公告…', empty: '暂无公告', unknown: '公告暂未获取', loadError: '公告加载失败', retry: '重试',
  markError: '已读状态未保存，请重试', bulkError: '部分公告未能标记已读，请重试',
  saving: '正在保存已读状态…', saved: '已标记已读', reading: '点击条目展开完整公告',
  refresh: '刷新公告',
} : {
  title: 'Announcements', centerTitle: 'Announcements', close: 'Close announcements', back: 'All announcements',
  allRead: 'Mark all read', readDone: 'All caught up', unread: 'Unread', read: 'Read',
  loading: 'Loading announcements…', empty: 'No announcements', unknown: 'Announcements not loaded', loadError: 'Could not load announcements', retry: 'Retry',
  markError: 'Read status was not saved. Please retry.', bulkError: 'Some announcements could not be marked as read. Please retry.',
  saving: 'Saving read status…', saved: 'Marked as read', reading: 'Select an item to read in full',
  refresh: 'Refresh announcements',
})

const announcements = computed(() => announcementStore.announcements)
const unreadCount = computed(() => announcementStore.unreadCount)
const loading = computed(() => announcementStore.loading)
const loadError = computed(() => announcementStore.error)
const hasLoaded = computed(() => announcementStore.loaded)
const latestAnnouncement = computed(() => announcements.value[0] ?? null)
const selected = computed(() => announcements.value.find(item => item.id === selectedId.value))
const unreadLabel = computed(() => !hasLoaded.value ? (loading.value ? copy.value.loading : copy.value.unknown) : locale.value.startsWith('zh') ? `${unreadCount.value} 条未读` : `${unreadCount.value} unread`)
const triggerTooltip = computed(() => {
  const parts = [copy.value.title]
  if (unreadCount.value > 0) parts.push(unreadLabel.value)
  if (latestAnnouncement.value?.title) parts.push(latestAnnouncement.value.title)
  return parts.join(' · ')
})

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

function formatDate(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale.value.startsWith('zh') ? 'zh-CN' : 'en-US', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date)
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
  // 真实运行环境中统一在宽屏居中阅读弹窗中展示完整公告，避免在窄浮层里挤成一团；
  // 独立单测仅挂载 card 变体且无全局弹窗宿主时，平滑回退到浮层详情。
  if (props.variant === 'header' || announcementStore.modalHostAvailable) {
    open.value = false
    selectedId.value = null
    returnFocus = null
    announcementStore.openAnnouncement(item)
    return
  }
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
function restoreFocus(event: Event) {
  if (returnFocus?.isConnected) {
    event.preventDefault()
    returnFocus.focus({ preventScroll: true })
  }
  returnFocus = null
}

watch(() => authStore.user?.id, userId => {
  viewGeneration++
  open.value = false
  selectedId.value = null
  readErrors.value.clear()
  readingIds.value.clear()
  bulkError.value = false
  bulkBusy.value = false
  if (userId) void announcementStore.fetchAnnouncements()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { viewGeneration++ })
</script>

<template>
  <div v-if="authStore.user" ref="root" class="pearl-ann-center" :class="{ 'is-card': variant === 'card' }">
    <PopoverRoot v-model:open="open">
      <PopoverAnchor v-if="variant === 'card'" as-child>
        <section class="pearl-ann-card" :aria-label="copy.title">
          <header class="pearl-ann-card-heading">
            <h2><UiIcon name="bell" :size="15" />{{ copy.title }}<span v-if="unreadCount" :key="unreadCount" class="pearl-ann-unread" data-pop="true">{{ unreadCount > 99 ? '99+' : unreadCount }}</span></h2>
            <button type="button" class="pearl-ann-icon-button" :disabled="loading" :aria-label="copy.refresh" @click="refresh"><RefreshCw :size="14" :class="{ 'pearl-ann-spin': loading }" /></button>
          </header>
          <div v-if="loadError" class="pearl-ann-error" role="alert"><span>{{ copy.loadError }}</span><button type="button" :disabled="loading" @click="refresh">{{ copy.retry }}</button></div>
          <div v-if="loading && !announcements.length" class="pearl-ann-empty" role="status"><LoaderCircle :size="16" class="pearl-ann-spin" />{{ copy.loading }}</div>
          <div v-else-if="!announcements.length && !loadError" class="pearl-ann-empty">{{ hasLoaded ? copy.empty : copy.unknown }}</div>
          <div v-else class="pearl-ann-card-list">
            <button v-for="item in announcements.slice(0, 3)" :key="item.id" type="button" class="pearl-ann-list-item" :aria-label="`${item.read_at ? copy.read : copy.unread}：${item.title}`" @click="read(item, $event)">
              <span class="pearl-ann-read-dot" :class="{ 'is-read': item.read_at }" />
              <span><strong>{{ item.title }}</strong><time class="pearl-ann-meta" :datetime="item.created_at">{{ formatDate(item.created_at) }}</time></span>
              <ChevronRight :size="13" />
            </button>
          </div>
          <button v-if="announcements.length" type="button" class="pearl-ann-card-all" @click="selectedId = null; returnFocus = $event.currentTarget as HTMLElement; open = true">{{ copy.back }}<ChevronRight :size="13" /></button>
        </section>
      </PopoverAnchor>
      <PearlTooltip v-else :text="triggerTooltip" side="bottom" :disabled="open">
        <PopoverTrigger class="pearl-ann-trigger" :class="{ 'has-unread': unreadCount > 0 }" :aria-label="`${copy.title}，${unreadLabel}`" @click="selectedId = null; returnFocus = null">
          <UiIcon name="bell" :size="16" />
          <span v-if="unreadCount" :key="unreadCount" class="pearl-ann-unread" data-pop="true" aria-hidden="true">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
        </PopoverTrigger>
      </PearlTooltip>
      <PopoverPortal>
        <PopoverContent class="pearl-ui pearl-ann-popover" align="end" :side-offset="10" :collision-padding="12" :aria-label="selected ? `${copy.title}：${selected.title}` : copy.centerTitle" @close-auto-focus="restoreFocus">
          <div class="pearl-ann-heading">
            <strong>{{ copy.centerTitle }}<span v-if="unreadCount" class="pearl-ann-unread">{{ unreadCount > 99 ? '99+' : unreadCount }}</span></strong>
            <div>
              <button type="button" class="pearl-ann-icon-button" :disabled="loading" :aria-label="copy.refresh" @click="refresh"><RefreshCw :size="14" :class="{ 'pearl-ann-spin': loading }" /></button>
              <button type="button" class="pearl-ann-icon-button" :aria-label="copy.close" @click="open = false"><X :size="16" /></button>
            </div>
          </div>
          <div v-if="loadError" class="pearl-ann-error" role="alert"><span>{{ copy.loadError }}</span><button type="button" :disabled="loading" @click="refresh">{{ copy.retry }}</button></div>
          <template v-if="selected">
            <button type="button" class="pearl-ann-back" @click="selectedId = null"><ArrowLeft :size="13" />{{ copy.back }}</button>
            <article class="pearl-ann-detail"><time class="pearl-ann-meta" :datetime="selected.created_at">{{ formatDate(selected.created_at) }}</time><h2>{{ selected.title }}</h2><div class="pearl-ann-markdown" v-html="renderedContent" /></article>
            <div v-if="readingIds.has(selected.id)" class="pearl-ann-read-state" role="status"><LoaderCircle :size="13" class="pearl-ann-spin" />{{ copy.saving }}</div>
            <div v-else-if="readErrors.has(selected.id) && !selected.read_at" class="pearl-ann-error" role="alert"><span>{{ copy.markError }}</span><button type="button" @click="markRead(selected.id)">{{ copy.retry }}</button></div>
            <div v-else-if="selected.read_at" class="pearl-ann-read-state"><CheckCheck :size="13" />{{ copy.saved }}</div>
          </template>
          <template v-else>
            <div class="pearl-ann-list-toolbar">
              <span aria-live="polite">{{ hasLoaded && !unreadCount ? copy.readDone : unreadLabel }}</span>
              <button type="button" :disabled="!unreadCount || bulkBusy || readingIds.size > 0" @click="markAllRead"><LoaderCircle v-if="bulkBusy" :size="13" class="pearl-ann-spin" /><CheckCheck v-else :size="13" />{{ copy.allRead }}</button>
            </div>
            <div v-if="bulkError" class="pearl-ann-error" role="alert"><span>{{ copy.bulkError }}</span><button type="button" :disabled="bulkBusy" @click="markAllRead">{{ copy.retry }}</button></div>
            <div v-if="loading && !announcements.length" class="pearl-ann-empty" role="status"><LoaderCircle :size="18" class="pearl-ann-spin" />{{ copy.loading }}</div>
            <div v-else-if="!announcements.length && !loadError" class="pearl-ann-empty">{{ hasLoaded ? copy.empty : copy.unknown }}</div>
            <div v-else class="pearl-ann-list">
              <button v-for="item in announcements" :key="item.id" type="button" class="pearl-ann-list-item" :class="{ 'is-unread': !item.read_at }" :aria-label="`${item.read_at ? copy.read : copy.unread}：${item.title}`" @click="read(item)">
                <span class="pearl-ann-read-dot" :class="{ 'is-read': item.read_at }" />
                <span>
                  <strong>{{ item.title }}</strong>
                  <span class="pearl-ann-item-foot">
                    <time class="pearl-ann-meta" :datetime="item.created_at">{{ formatDate(item.created_at) }}</time>
                    <span v-if="!item.read_at" class="pearl-ann-unread-pill">{{ copy.unread }}</span>
                  </span>
                </span>
                <ChevronRight :size="14" />
              </button>
            </div>
          </template>
          <div class="pearl-ann-footer"><span>{{ copy.reading }}</span></div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
</template>

<style>
.pearl-ann-center.is-card{display:block}.pearl-ann-card{min-width:0;padding:16px;border:1px solid var(--border);border-radius:13px;background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight)}.pearl-ann-card-heading,.pearl-ann-card-heading h2{display:flex;align-items:center;gap:8px}.pearl-ann-card-heading{justify-content:space-between}.pearl-ann-card-heading h2{font-size:13px;font-weight:600}.pearl-ann-card-heading h2>svg{color:var(--muted)}.pearl-ann-card-list{margin-top:10px}.pearl-ann-card-list .pearl-ann-list-item{padding:10px 4px;border-radius:8px}.pearl-ann-card-list .pearl-ann-list-item strong{white-space:normal;overflow-wrap:anywhere;line-height:1.55}.pearl-ann-card-all{display:flex;align-items:center;gap:4px;margin-top:8px;font-size:12.5px;color:var(--accent)}
.pearl-ann-center{display:inline-flex;align-items:center;flex:none;min-width:0}
.pearl-ann-trigger{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:34px;height:34px;padding:0 8px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--muted,#667085);font-size:12px;flex:none;white-space:nowrap;transition:background-color .16s ease,border-color .16s ease,color .16s ease}
.pearl-ann-trigger.has-unread{border-color:color-mix(in srgb,var(--accent,#527f71) 26%,var(--border,#dfe3e7));background:color-mix(in srgb,var(--accent,#527f71) 8%,var(--surface,#fff));color:var(--accent,#527f71)}
.pearl-ann-trigger>svg{flex:none}
.pearl-ann-trigger:hover,.pearl-ann-trigger[data-state=open]{background:var(--surface-soft,#f4f6f5);border-color:var(--border,#dfe3e7);color:var(--text,#25292b)}
.pearl-ann-trigger.has-unread:hover,.pearl-ann-trigger.has-unread[data-state=open]{background:color-mix(in srgb,var(--accent,#527f71) 14%,var(--surface,#fff));border-color:color-mix(in srgb,var(--accent,#527f71) 42%,var(--border,#dfe3e7));color:var(--accent,#527f71)}
.pearl-ann-unread{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 5px;border-radius:999px;font-size:10.5px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums;background:var(--accent,#527f71);color:var(--on-accent,#fff)}
.pearl-ann-unread[data-pop='true']{animation:ui-badge-pop var(--ui-dur-slow,320ms) var(--ui-ease-spring,cubic-bezier(0.34,1.56,0.64,1))}
.pearl-ann-popover{box-sizing:border-box;width:min(410px,calc(100vw - 24px));max-height:min(540px,var(--reka-popover-content-available-height,calc(100dvh - 32px)));overflow-y:auto;overscroll-behavior:contain;background:var(--surface,#fff);color:var(--text,#25292b);border:1px solid var(--border,#dfe3e7);border-radius:min(var(--radius-overlay,16px),18px);box-shadow:0 16px 44px rgba(15,23,42,.16);padding:16px 18px;z-index:110;animation:pearl-ann-popover-in 140ms ease-out}
.pearl-ann-heading{display:flex;align-items:center;justify-content:space-between;gap:14px}.pearl-ann-heading>strong{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600}.pearl-ann-heading>div{display:flex;align-items:center;gap:4px}
.pearl-ann-icon-button{display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:6px;background:none;padding:0;color:var(--muted,#667085)}.pearl-ann-icon-button:hover{background:var(--surface-soft,#f4f6f5);color:var(--text,#25292b)}
.pearl-ann-list-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0 8px;font-size:11.5px;color:var(--muted,#667085)}
.pearl-ann-list-toolbar button,.pearl-ann-back{display:inline-flex;align-items:center;gap:5px;border:0;background:none;padding:2px 4px;border-radius:5px;color:var(--muted,#667085);font-size:11.5px;line-height:1.4}
.pearl-ann-list-toolbar button:not(:disabled):hover,.pearl-ann-back:hover{color:var(--accent,#527f71);background:var(--surface-soft,#f4f6f5)}
.pearl-ann-list{display:grid;gap:2px}
.pearl-ann-list-item{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:11px 8px;background:none;border:0;border-top:1px solid color-mix(in srgb,var(--border,#dfe3e7) 75%,transparent);border-radius:8px;color:var(--text,#25292b);min-width:0;transition:background-color .14s ease}
.pearl-ann-list-item:first-child{border-top-color:transparent}
.pearl-ann-list-item:hover{background:var(--surface-soft,#f4f6f5)}
.pearl-ann-list-item>span:nth-child(2){min-width:0;flex:1}.pearl-ann-list-item>svg{flex:none;margin-top:3px;color:var(--muted,#667085);transition:transform .14s ease,color .14s ease}.pearl-ann-list-item:hover>svg{color:var(--accent,#527f71);transform:translateX(2px)}
.pearl-ann-list-item strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;font-weight:550;line-height:1.5;overflow-wrap:anywhere}.pearl-ann-list-item:hover strong{color:var(--accent,#527f71)}
.pearl-ann-item-foot{display:flex;align-items:center;gap:8px;margin-top:5px}
.pearl-ann-unread-pill{display:inline-flex;align-items:center;padding:1px 6px;border-radius:999px;background:var(--accent-soft,#e5f0eb);color:var(--accent,#527f71);font-size:10px;font-weight:600;line-height:1.5}
.pearl-ann-read-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--accent,#527f71);margin-top:7px}.pearl-ann-read-dot.is-read{background:var(--border,#dfe3e7)}
.pearl-ann-meta{display:block;font-size:11px;color:var(--muted,#667085);line-height:1.4;margin-top:0}.pearl-ann-back{margin:12px 0 14px}
.pearl-ann-detail h2{font-size:1.0625rem;font-weight:560;line-height:1.55;letter-spacing:-.2px;margin:8px 0 14px;overflow-wrap:anywhere}
.pearl-ann-markdown{font-size:.8125rem;line-height:1.8;overflow-wrap:anywhere}.pearl-ann-markdown p,.pearl-ann-markdown ul,.pearl-ann-markdown ol{margin:0 0 12px}.pearl-ann-markdown ul,.pearl-ann-markdown ol{padding-left:1.4em}.pearl-ann-markdown ul{list-style:disc}.pearl-ann-markdown ol{list-style:decimal}.pearl-ann-markdown a{color:var(--accent,#527f71);text-decoration:underline;text-underline-offset:3px}.pearl-ann-markdown img{max-width:100%;height:auto}.pearl-ann-markdown pre{max-width:100%;overflow:auto;padding:10px;border-radius:6px;background:var(--surface-soft,#f4f6f5)}.pearl-ann-markdown table{display:block;max-width:100%;overflow:auto;border-collapse:collapse}.pearl-ann-markdown th,.pearl-ann-markdown td{padding:5px;border:1px solid var(--border,#dfe3e7)}.pearl-ann-markdown blockquote{margin:10px 0;padding-left:12px;border-left:2px solid var(--accent,#527f71)}
.pearl-ann-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:9px;border-top:1px solid var(--border,#dfe3e7);margin-top:10px;padding-top:10px}.pearl-ann-footer>span{font-size:11px;line-height:1.5;color:var(--muted,#667085)}
.pearl-ann-error{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;padding:9px 10px;border-radius:8px;background:color-mix(in srgb,#dc4444 9%,var(--surface,#fff));color:var(--danger,#b42318);font-size:12px;line-height:1.55}.pearl-ann-error span{min-width:0;overflow-wrap:anywhere}.pearl-ann-error button{flex:none;background:none;border:0;padding:3px;color:inherit;text-decoration:underline;font-size:inherit}
.pearl-ann-empty{display:flex;align-items:center;justify-content:center;gap:8px;min-height:96px;color:var(--muted,#667085);font-size:12.5px}.pearl-ann-read-state{display:flex;align-items:center;gap:6px;margin-top:14px;color:var(--muted,#667085);font-size:11.5px}
.pearl-ann-center button:focus-visible,.pearl-ann-popover button:focus-visible,.pearl-ann-popover a:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent,#527f71) 34%,transparent)}.pearl-ann-popover button:disabled{opacity:.5;cursor:default}.pearl-ann-spin{animation:pearl-ann-spin 1s linear infinite}
@keyframes pearl-ann-popover-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:translateY(0)}}
@keyframes pearl-ann-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.pearl-ann-popover,.pearl-ann-spin,.pearl-ann-unread[data-pop='true']{animation:none}}
</style>
