<template>
  <PearlDialog :show="Boolean(displayedAnnouncement)" :title="displayedAnnouncement?.title || t('announcements.title')" :show-close-button="preview" :close-on-escape="preview" @close="handleDismiss">
    <template v-if="displayedAnnouncement">
      <p class="pearl-announcement-date"><time>{{ formatRelativeWithDateTime(displayedAnnouncement.created_at) }}</time></p>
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
.pearl-announcement-date{margin:0 0 18px;font-size:11px;color:var(--muted)}
.pearl-announcement-content{background:transparent;color:var(--text);font-size:14px;line-height:1.85;overflow-wrap:anywhere}
.pearl-announcement-content :deep(:is(h1,h2,h3,h4,strong)){color:var(--text)}
.pearl-announcement-content :deep(a){color:var(--accent)}
.pearl-announcement-content :deep(img){max-width:100%;height:auto}
.pearl-announcement-content :deep(pre){max-width:100%;overflow:auto;background:var(--surface-soft);color:var(--text)}
.pearl-announcement-dismiss{padding:9px 16px;border:1px solid var(--border);border-radius:8px;background:var(--accent);color:var(--accent-foreground,#fff);font-size:12px}
</style>
