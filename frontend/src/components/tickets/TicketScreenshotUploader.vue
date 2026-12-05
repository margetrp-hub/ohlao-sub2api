<template>
  <div
    class="space-y-2 rounded-xl border border-dashed border-gray-300 p-3 transition dark:border-dark-600"
    :class="{ 'border-primary-500 bg-primary-50/40 dark:bg-primary-950/20': dragging }"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
    @paste="onPaste"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        <Paperclip :size="15" />
        <span>{{ t('tickets.attachment.hint', { max: maxFiles }) }}</span>
      </div>
      <label
        class="btn btn-secondary btn-sm cursor-pointer"
        :class="{ 'pointer-events-none opacity-50': uploading || modelValue.length >= maxFiles }"
      >
        <input
          type="file"
          class="hidden"
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.pdf"
          multiple
          :disabled="uploading || modelValue.length >= maxFiles"
          @change="onFileSelect"
        />
        <span>{{ uploading ? t('tickets.attachment.uploading') : t('tickets.attachment.select') }}</span>
      </label>
    </div>

    <div v-if="modelValue.length > 0" class="flex flex-wrap gap-2 pt-1">
      <div
        v-for="(att, idx) in modelValue"
        :key="att.id"
        class="relative rounded-lg border border-gray-200 p-1 dark:border-dark-700"
      >
        <TicketAttachmentImage :attachment="att" />
        <button
          type="button"
          class="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow hover:bg-red-600"
          :title="t('tickets.attachment.remove')"
          @click="removeAt(idx)"
        >
          <X :size="12" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Paperclip, X } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { uploadTicketScreenshot, type TicketAttachment } from '@/api/tickets'
import TicketAttachmentImage from './TicketAttachmentImage.vue'

const props = withDefaults(
  defineProps<{
    modelValue: TicketAttachment[]
    maxFiles?: number
  }>(),
  { maxFiles: 5 },
)

const emit = defineEmits<{
  'update:modelValue': [value: TicketAttachment[]]
}>()

const { t } = useI18n()
const appStore = useAppStore()
const uploading = ref(false)
const dragging = ref(false)

const ALLOWED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
])
const MAX_BYTES = 10 * 1024 * 1024

function isAllowedAttachmentFile(file: File): boolean {
  if (ALLOWED_TYPES.has(file.type)) {
    return true
  }
  const lowerName = file.name.toLowerCase()
  if (
    lowerName.endsWith('.pdf') &&
    (!file.type || file.type === 'application/x-pdf' || file.type === 'application/octet-stream')
  ) {
    return true
  }
  return false
}

async function handleFiles(fileList: File[] | FileList | null) {
  if (!fileList || fileList.length === 0) return
  const files = Array.from(fileList)
  const remaining = Math.max(0, props.maxFiles - props.modelValue.length)
  if (remaining === 0) {
    appStore.showError(t('tickets.attachment.tooMany', { max: props.maxFiles }))
    return
  }

  const next = [...props.modelValue]
  uploading.value = true
  try {
    for (const file of files.slice(0, remaining)) {
      if (!isAllowedAttachmentFile(file)) {
        appStore.showError(t('tickets.attachment.invalidType'))
        continue
      }
      if (file.size <= 0 || file.size > MAX_BYTES) {
        appStore.showError(t('tickets.attachment.tooLarge'))
        continue
      }
      const uploaded = await uploadTicketScreenshot(file)
      next.push(uploaded)
      emit('update:modelValue', [...next])
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : t('tickets.attachment.uploadFailed')
    appStore.showError(msg)
  } finally {
    uploading.value = false
  }
}

function onFileSelect(e: Event) {
  const input = e.target as HTMLInputElement
  void handleFiles(input.files)
  input.value = ''
}

function onDrop(e: DragEvent) {
  dragging.value = false
  void handleFiles(e.dataTransfer?.files ?? null)
}

function onPaste(e: ClipboardEvent) {
  const items = e.clipboardData?.items
  if (!items) return
  const images: File[] = []
  for (const item of Array.from(items)) {
    if (item.kind === 'file' && (item.type.startsWith('image/') || item.type === 'application/pdf')) {
      const f = item.getAsFile()
      if (f) images.push(f)
    }
  }
  if (images.length > 0) {
    e.preventDefault()
    void handleFiles(images)
  }
}

function removeAt(idx: number) {
  const next = [...props.modelValue]
  next.splice(idx, 1)
  emit('update:modelValue', next)
}

defineExpose({ handlePaste: onPaste })
</script>
