<template>
  <div class="inline-block">
    <div
      v-if="isPdf"
      class="flex w-64 max-w-full items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2 text-xs dark:border-dark-700 dark:bg-dark-800"
    >
      <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-500/12 text-red-600 dark:text-red-400">
        <FileText :size="18" />
      </div>
      <div class="min-w-0 flex-1">
        <p class="truncate font-medium text-[var(--text)]" :title="attachment.original_filename">
          {{ attachment.original_filename }}
        </p>
        <div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
          <span class="rounded bg-red-500/10 px-1 py-0.2 font-semibold text-red-600 dark:text-red-400">
            {{ t('tickets.attachment.pdfBadge') }}
          </span>
          <span>{{ formatFileSize(attachment.size_bytes) }}</span>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <button
          type="button"
          class="rounded border border-[var(--border)] bg-white p-1.5 text-[var(--text)] transition hover:border-primary-400 hover:text-primary-600 dark:bg-dark-900"
          :title="t('tickets.attachment.pdfPreview')"
          :disabled="pdfBusy"
          @click="previewPdf"
        >
          <ExternalLink :size="13" />
        </button>
        <button
          type="button"
          class="rounded border border-[var(--border)] bg-white p-1.5 text-[var(--text)] transition hover:border-primary-400 hover:text-primary-600 dark:bg-dark-900"
          :title="t('tickets.attachment.pdfDownload')"
          :disabled="pdfBusy"
          @click="downloadPdf"
        >
          <Download :size="13" />
        </button>
      </div>
    </div>

    <div
      v-else-if="loading"
      class="flex h-24 w-32 items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-xs text-gray-400 dark:border-dark-700 dark:bg-dark-800"
    >
      {{ t('tickets.attachment.loading') }}
    </div>
    <div
      v-else-if="failed"
      class="flex h-24 w-32 items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2 text-center text-xs text-red-500 dark:border-red-900/40 dark:bg-red-950/30"
    >
      {{ t('tickets.attachment.loadFailed') }}
    </div>
    <button
      v-else-if="objectUrl"
      type="button"
      class="group relative block overflow-hidden rounded-lg border border-gray-200 bg-gray-50 transition hover:border-primary-400 dark:border-dark-700 dark:bg-dark-800"
      :title="attachment.original_filename"
      @click="lightboxOpen = true"
    >
      <img
        :src="objectUrl"
        :alt="attachment.original_filename"
        class="h-24 w-auto max-w-[180px] object-cover"
      />
      <span
        class="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/55 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition group-hover:opacity-100"
      >
        {{ attachment.original_filename }}
      </span>
    </button>

    <Teleport to="body">
      <div
        v-if="lightboxOpen && objectUrl"
        class="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        @click.self="lightboxOpen = false"
      >
        <div class="relative max-h-[90vh] max-w-[92vw]">
          <button
            type="button"
            class="absolute -right-3 -top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-gray-800 shadow hover:bg-white"
            @click="lightboxOpen = false"
          >
            <X :size="16" />
          </button>
          <img
            :src="objectUrl"
            :alt="attachment.original_filename"
            class="max-h-[86vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
          />
          <p class="mt-2 text-center text-xs text-gray-300">
            {{ attachment.original_filename }}
          </p>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, ExternalLink, FileText, X } from '@lucide/vue'
import { fetchTicketAttachmentBlob, type TicketAttachment } from '@/api/tickets'
import { useAppStore } from '@/stores/app'

const props = defineProps<{
  attachment: TicketAttachment
  ticketId?: number
  scope?: 'user' | 'subsite' | 'admin'
}>()

const { t } = useI18n()
const appStore = useAppStore()
const loading = ref(true)
const failed = ref(false)
const pdfBusy = ref(false)
const objectUrl = ref('')
const lightboxOpen = ref(false)
let loadVersion = 0
let unmounted = false

const isPdf = computed(() => {
  return (
    props.attachment.mime_type === 'application/pdf' ||
    props.attachment.original_filename.toLowerCase().endsWith('.pdf')
  )
})

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function revoke() {
  if (objectUrl.value) {
    URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = ''
  }
}

async function ensurePdfObjectUrl(): Promise<string> {
  if (objectUrl.value) return objectUrl.value
  const version = loadVersion
  const rawBlob = await fetchTicketAttachmentBlob(props.attachment.id, props.ticketId, props.scope)
  if (unmounted || version !== loadVersion) {
    throw new Error('Attachment request cancelled')
  }
  const pdfBlob =
    rawBlob.type === 'application/pdf' ? rawBlob : new Blob([rawBlob], { type: 'application/pdf' })
  const url = URL.createObjectURL(pdfBlob)
  if (unmounted || version !== loadVersion) {
    URL.revokeObjectURL(url)
    throw new Error('Attachment request cancelled')
  }
  revoke()
  objectUrl.value = url
  return url
}

async function previewPdf(): Promise<void> {
  if (pdfBusy.value) return
  if (objectUrl.value) {
    window.open(objectUrl.value, '_blank', 'noopener,noreferrer')
    return
  }
  const win = window.open('', '_blank')
  if (win) {
    win.opener = null
  }
  pdfBusy.value = true
  try {
    const url = await ensurePdfObjectUrl()
    if (win) {
      win.location.href = url
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  } catch {
    win?.close()
    appStore.showError(t('tickets.attachment.loadFailed'))
  } finally {
    pdfBusy.value = false
  }
}

async function downloadPdf(): Promise<void> {
  if (pdfBusy.value) return
  pdfBusy.value = true
  try {
    const url = await ensurePdfObjectUrl()
    const a = document.createElement('a')
    a.href = url
    a.download = props.attachment.original_filename || 'attachment.pdf'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } catch {
    appStore.showError(t('tickets.attachment.loadFailed'))
  } finally {
    pdfBusy.value = false
  }
}

async function load() {
  const version = ++loadVersion
  revoke()
  if (isPdf.value) {
    loading.value = false
    failed.value = false
    return
  }
  loading.value = true
  failed.value = false
  try {
    const blob = await fetchTicketAttachmentBlob(props.attachment.id, props.ticketId, props.scope)
    if (unmounted || version !== loadVersion) return
    const nextUrl = URL.createObjectURL(blob)
    if (unmounted || version !== loadVersion) {
      URL.revokeObjectURL(nextUrl)
      return
    }
    revoke()
    objectUrl.value = nextUrl
  } catch {
    if (unmounted || version !== loadVersion) return
    failed.value = true
  } finally {
    if (!unmounted && version === loadVersion) {
      loading.value = false
    }
  }
}

onMounted(load)
watch(() => [props.attachment.id, props.ticketId, props.scope], load)
onBeforeUnmount(() => {
  unmounted = true
  loadVersion += 1
  revoke()
})
</script>
