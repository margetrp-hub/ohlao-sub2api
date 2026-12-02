<template>
  <div class="inline-block">
    <div
      v-if="loading"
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
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { fetchTicketAttachmentBlob, type TicketAttachment } from '@/api/tickets'

const props = defineProps<{
  attachment: TicketAttachment
  ticketId?: number
  scope?: 'user' | 'subsite' | 'admin'
}>()

const { t } = useI18n()
const loading = ref(true)
const failed = ref(false)
const objectUrl = ref('')
const lightboxOpen = ref(false)

function revoke() {
  if (objectUrl.value) {
    URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = ''
  }
}

async function load() {
  revoke()
  loading.value = true
  failed.value = false
  try {
    const blob = await fetchTicketAttachmentBlob(props.attachment.id, props.ticketId, props.scope)
    objectUrl.value = URL.createObjectURL(blob)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(() => [props.attachment.id, props.ticketId], load)
onBeforeUnmount(revoke)
</script>
