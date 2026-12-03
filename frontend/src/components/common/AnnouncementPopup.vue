<template>
  <PearlDialog :show="Boolean(displayedAnnouncement)" :title="displayedAnnouncement?.title || t('announcements.title')" :show-close-button="preview" :close-on-escape="preview" @close="handleDismiss">
    <template v-if="displayedAnnouncement">
      <div class="pearl-announcement-meta-bar">
        <span class="pearl-announcement-badge"><span class="pearl-announcement-badge-dot" aria-hidden="true" />{{ t('announcements.title') }}</span>
        <time class="pearl-announcement-date">{{ formatRelativeWithDateTime(displayedAnnouncement.created_at) }}</time>
      </div>
      <div class="markdown-body pearl-announcement-content" v-html="renderedContent" />
    </template>
    <template #footer><button type="button" data-testid="announcement-popup-dismiss" class="pearl-announcement-dismiss" @click="handleDismiss">{{ preview ? t('common.close') : t('announcements.markRead') }}</button></template>
  </PearlDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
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

const { t } = useI18n()
const announcementStore = useAnnouncementStore()
const displayedAnnouncement = computed(() => (
  props.preview ? props.announcement : announcementStore.currentPopup
))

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

function handleDismiss() {
  if (props.preview) {
    emit('close')
    return
  }
  announcementStore.dismissPopup()
}

</script>

<style scoped>
.pearl-announcement-meta-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 12px;padding-bottom:10px;border-bottom:1px solid color-mix(in srgb,var(--border,#dfe3e7) 72%,transparent)}
.pearl-announcement-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:9999px;background:linear-gradient(135deg,rgba(37,99,235,.12),rgba(6,182,212,.10));border:1px solid rgba(37,99,235,.22);color:#1d4ed8;font-size:11px;font-weight:600;letter-spacing:.02em}
.pearl-announcement-badge-dot{width:6px;height:6px;border-radius:50%;background:linear-gradient(135deg,#2563eb,#06b6d4);box-shadow:0 0 0 3px rgba(37,99,235,.16)}
.pearl-announcement-date{margin:0;font-size:11px;color:var(--muted)}
.pearl-announcement-content{background:transparent;color:var(--text);font-size:13.5px;line-height:1.72;overflow-wrap:anywhere}
.pearl-announcement-content :deep(a){color:var(--accent)}
.pearl-announcement-content :deep(img){max-width:100%;height:auto}
.pearl-announcement-content :deep(pre){max-width:100%;overflow:auto;background:var(--surface-soft);color:var(--text)}
.pearl-announcement-dismiss{padding:9px 24px;border:0;border-radius:9999px;background:linear-gradient(135deg,#2563eb 0%,#0284c7 100%);color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.32),0 8px 20px -6px rgba(37,99,235,.48);transition:transform 140ms ease,box-shadow 140ms ease,filter 140ms ease}
.pearl-announcement-dismiss:hover{filter:brightness(1.05);transform:translateY(-1px);box-shadow:inset 0 1px 0 rgba(255,255,255,.38),0 10px 24px -6px rgba(37,99,235,.56)}
</style>
<style>
.pearl-dialog:has(.pearl-announcement-meta-bar){max-width:610px}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-header{padding:16px 22px 14px;background:linear-gradient(135deg,rgba(37,99,235,.10) 0%,rgba(14,165,233,.07) 52%,rgba(139,92,246,.08) 100%);border-bottom:1px solid color-mix(in srgb,var(--border,#dfe3e7) 85%,rgba(37,99,235,.2))}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-title{font-size:17px;font-weight:650;line-height:1.45;background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 65%,#0369a1 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-body{padding:16px 22px 18px}
.pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-footer{padding:12px 22px}
:root[data-theme='dark'] .pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-header{background:linear-gradient(135deg,rgba(59,130,246,.16) 0%,rgba(14,165,233,.11) 52%,rgba(167,139,250,.14) 100%)}
:root[data-theme='dark'] .pearl-dialog:has(.pearl-announcement-meta-bar) .pearl-dialog-title{background:linear-gradient(135deg,#f8fafc 0%,#93c5fd 60%,#67e8f9 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
:root[data-theme='dark'] .pearl-announcement-badge{background:linear-gradient(135deg,rgba(59,130,246,.22),rgba(6,182,212,.16));border-color:rgba(96,165,250,.35);color:#93c5fd}
</style>
