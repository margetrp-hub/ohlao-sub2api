<template>
  <PearlDialog
    :show="Boolean(displayedAnnouncement)"
    :title="displayedAnnouncement?.title || t('announcements.title')"
    :show-close-button="canCloseFreely"
    :close-on-escape="canCloseFreely"
    :close-on-click-outside="canCloseFreely"
    @close="handleDismiss"
  >
    <template v-if="displayedAnnouncement">
      <div class="pearl-announcement-meta-bar">
        <span class="pearl-announcement-badge">
          <span class="pearl-announcement-badge-dot" aria-hidden="true" />
          {{ t('announcements.title') }}
        </span>
        <div class="pearl-announcement-meta-right">
          <span v-if="isManualReading && totalCount > 1" class="pearl-announcement-counter">
            {{ currentIndex + 1 }} / {{ totalCount }}
          </span>
          <time class="pearl-announcement-date">{{ formatRelativeWithDateTime(displayedAnnouncement.created_at) }}</time>
        </div>
      </div>
      <div class="markdown-body pearl-announcement-content" v-html="renderedContent" />
    </template>
    <template #footer>
      <div class="pearl-announcement-footer-bar" :class="{ 'is-forced': isForcedPopup }">
        <div v-if="isManualReading" class="pearl-announcement-footer-status">
          <span v-if="isSavingRead" class="pearl-announcement-status-pill" role="status">
            <LoaderCircle :size="13" class="pearl-ann-modal-spin" />
            {{ isZh ? '正在保存已读状态…' : 'Saving read status…' }}
          </span>
          <span v-else-if="hasReadError" class="pearl-announcement-status-error" role="alert">
            <span>{{ isZh ? '已读状态未保存' : 'Read status not saved' }}</span>
            <button type="button" @click="retryMarkRead">{{ isZh ? '重试' : 'Retry' }}</button>
          </span>
          <span v-else-if="activeItem?.read_at" class="pearl-announcement-status-pill is-saved">
            <CheckCheck :size="13" />
            {{ isZh ? '已标记已读' : 'Marked as read' }}
          </span>
        </div>
        <div class="pearl-announcement-footer-actions">
          <div v-if="isManualReading && totalCount > 1" class="pearl-announcement-pager">
            <button type="button" class="pearl-announcement-nav-btn" :disabled="!canPrev" @click="navigateBy(-1)">
              <ChevronLeft :size="14" />
              <span>{{ isZh ? '上一条' : 'Prev' }}</span>
            </button>
            <button type="button" class="pearl-announcement-nav-btn" :disabled="!canNext" @click="navigateBy(1)">
              <span>{{ isZh ? '下一条' : 'Next' }}</span>
              <ChevronRight :size="14" />
            </button>
          </div>
          <button
            type="button"
            data-testid="announcement-popup-dismiss"
            class="pearl-announcement-dismiss"
            @click="handleDismiss"
          >
            {{ isForcedPopup ? t('announcements.markRead') : t('common.close') }}
          </button>
        </div>
      </div>
    </template>
  </PearlDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckCheck, ChevronLeft, ChevronRight, LoaderCircle } from '@lucide/vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useAnnouncementStore } from '@/stores/announcements'
import { formatRelativeWithDateTime } from '@/utils/format'
import type { Announcement, UserAnnouncement } from '@/types'
import '@/styles/announcement-markdown.css'
import PearlDialog from '@/ui/pearl/components/primitives/PearlDialog.vue'

type PreviewAnnouncement = Pick<Announcement | UserAnnouncement, 'title' | 'content' | 'created_at'>

const props = withDefaults(defineProps<{
  announcement?: PreviewAnnouncement | null
  preview?: boolean
}>(), {
  announcement: null,
  preview: false,
})

const emit = defineEmits<{
  close: []
}>()

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const announcementStore = useAnnouncementStore()

const isForcedPopup = computed(() => !props.preview && Boolean(announcementStore.currentPopup))
const isManualReading = computed(
  () => !props.preview && !announcementStore.currentPopup && Boolean(announcementStore.activeAnnouncement),
)
const canCloseFreely = computed(() => props.preview || isManualReading.value)

const displayedAnnouncement = computed(() => {
  if (props.preview) return props.announcement
  return announcementStore.currentPopup || announcementStore.activeAnnouncement
})

const activeItem = computed<UserAnnouncement | null>(() => (
  isManualReading.value ? announcementStore.activeAnnouncement : null
))

const totalCount = computed(() => announcementStore.announcements.length)
const currentIndex = computed(() => {
  if (!activeItem.value) return -1
  return announcementStore.announcements.findIndex(item => item.id === activeItem.value?.id)
})
const canPrev = computed(() => currentIndex.value > 0)
const canNext = computed(() => currentIndex.value >= 0 && currentIndex.value < totalCount.value - 1)

const isSavingRead = computed(() => Boolean(activeItem.value && announcementStore.readingIds.includes(activeItem.value.id)))
const hasReadError = computed(() => Boolean(activeItem.value && !activeItem.value.read_at && announcementStore.readFailedIds.includes(activeItem.value.id)))

marked.setOptions({
  breaks: true,
  gfm: true,
})

const renderedContent = computed(() => {
  const content = displayedAnnouncement.value?.content
  if (!content) return ''
  const html = marked.parse(content) as string
  return DOMPurify.sanitize(html)
})

function navigateBy(delta: number) {
  const nextIdx = currentIndex.value + delta
  const target = announcementStore.announcements[nextIdx]
  if (target) {
    announcementStore.openAnnouncement(target)
  }
}

function retryMarkRead() {
  if (activeItem.value) {
    void announcementStore.markAsRead(activeItem.value.id)
  }
}

function handleDismiss() {
  if (props.preview) {
    emit('close')
    return
  }
  if (announcementStore.currentPopup) {
    announcementStore.dismissPopup()
    return
  }
  announcementStore.closeAnnouncement()
}
</script>

<style scoped>
.pearl-announcement-meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 0 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--border, #dfe3e7) 80%, transparent);
}
.pearl-announcement-meta-right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.pearl-announcement-counter {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border, #dfe3e7);
  background: var(--surface-soft, #f4f6f5);
  color: var(--muted);
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.pearl-announcement-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 11px;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--accent, #2563eb) 11%, var(--surface, #fff));
  border: 1px solid color-mix(in srgb, var(--accent, #2563eb) 28%, var(--border, #dfe3e7));
  color: var(--accent, #1d4ed8);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.pearl-announcement-badge-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent, #2563eb);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent, #2563eb) 18%, transparent);
}
.pearl-announcement-date {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.pearl-announcement-content {
  background: transparent;
  color: var(--text);
  font-size: 14px;
  line-height: 1.78;
  overflow-wrap: anywhere;
}
.pearl-announcement-content :deep(a) { color: var(--accent); }
.pearl-announcement-content :deep(img) { max-width: 100%; height: auto; border-radius: 10px; }
.pearl-announcement-content :deep(pre) { max-width: 100%; overflow: auto; background: var(--surface-soft); color: var(--text); }
.pearl-announcement-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  width: 100%;
}
.pearl-announcement-footer-bar.is-forced {
  justify-content: flex-end;
}
.pearl-announcement-footer-status {
  display: inline-flex;
  align-items: center;
  min-width: 0;
}
.pearl-announcement-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}
.pearl-announcement-status-pill.is-saved {
  color: var(--accent, #527f71);
}
.pearl-announcement-status-error {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--danger, #b42318);
}
.pearl-announcement-status-error button {
  border: 0;
  background: none;
  padding: 0;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.pearl-announcement-footer-actions {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}
.pearl-announcement-pager {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.pearl-announcement-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border, #dfe3e7);
  border-radius: 9999px;
  background: var(--surface, #fff);
  color: var(--text, #1f2937);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}
.pearl-announcement-nav-btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent, #2563eb) 42%, var(--border, #dfe3e7));
  color: var(--accent, #2563eb);
  background: color-mix(in srgb, var(--accent, #2563eb) 6%, var(--surface, #fff));
}
.pearl-announcement-nav-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.pearl-announcement-dismiss {
  padding: 9px 26px;
  border: 0;
  border-radius: 9999px;
  background: var(--accent, #2563eb);
  color: var(--on-accent, #fff);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 8px 20px -8px color-mix(in srgb, var(--accent, #2563eb) 65%, transparent);
  transition: transform 140ms ease, box-shadow 140ms ease, filter 140ms ease;
}
.pearl-announcement-dismiss:hover {
  filter: brightness(1.06);
  transform: translateY(-1px);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.3), 0 10px 24px -8px color-mix(in srgb, var(--accent, #2563eb) 75%, transparent);
}
.pearl-ann-modal-spin {
  animation: pearl-ann-modal-spin 1s linear infinite;
}
@keyframes pearl-ann-modal-spin {
  to { transform: rotate(360deg); }
}
@media (max-width: 640px) {
  .pearl-announcement-footer-bar { flex-direction: column; align-items: stretch; }
  .pearl-announcement-footer-actions { margin-left: 0; justify-content: space-between; width: 100%; }
}
</style>
<style>
.pearl-dialog:has(.pearl-announcement-meta-bar) {
  width: min(820px, calc(100vw - 32px));
  max-width: 820px;
  max-height: min(86dvh, 840px);
}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-header {
  padding: 18px 28px 16px;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent, #2563eb) 9%, var(--surface, #fff)) 0%,
    var(--surface, #fff) 68%
  );
  border-bottom: 1px solid color-mix(in srgb, var(--border, #dfe3e7) 85%, color-mix(in srgb, var(--accent, #2563eb) 22%, transparent));
}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-title {
  font-family: var(--font-display, inherit);
  font-size: 19px;
  font-weight: 640;
  line-height: 1.4;
  letter-spacing: -0.02em;
  color: var(--text, #0f172a);
}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-body {
  padding: 20px 28px 24px;
}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-footer {
  padding: 14px 28px;
}
@media (max-width: 640px) {
  .pearl-dialog:has(.pearl-announcement-meta-bar) {
    width: calc(100vw - 20px);
    max-height: calc(100dvh - 24px);
  }
  .pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-header,
  .pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-body,
  .pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-footer {
    padding-inline: 18px;
  }
  .pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-title {
    font-size: 17px;
  }
}
</style>
