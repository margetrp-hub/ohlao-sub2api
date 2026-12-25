<template>
  <BaseDialog
    v-bind="$attrs"
    :show="show"
    :title="title"
    :subtitle="subtitle"
    :width="width"
    :close-on-escape="closeOnEscape"
    :close-on-click-outside="closeOnClickOutside"
    :show-close-button="showCloseButton"
    :z-index="zIndex"
    :presentation="presentation"
    @close="handleCancel"
  >
    <div class="space-y-4">
      <p class="text-sm text-ui-muted">{{ message }}</p>
      <slot></slot>
    </div>

    <template #footer>
      <div class="flex justify-end space-x-3">
        <button
          @click="handleCancel"
          type="button"
          data-testid="confirm-dialog-cancel"
          class="rounded-[var(--radius-control,0.5rem)] border border-ui-border bg-white px-4 py-2 text-sm font-medium text-ui-text-default hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:bg-dark-700 dark:hover:bg-dark-600 dark:focus:ring-offset-dark-800"
        >
          {{ cancelText }}
        </button>
        <button
          @click="handleConfirm"
          type="button"
          data-testid="confirm-dialog-confirm"
          :class="[
            'rounded-[var(--radius-control,0.5rem)] px-4 py-2 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-dark-800',
            danger
              ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500'
              : 'bg-primary-600 hover:bg-primary-700 focus:ring-primary-500'
          ]"
        >
          {{ confirmText }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from './BaseDialog.vue'

const { t } = useI18n()

interface Props {
  show: boolean
  title: string
  subtitle?: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  width?: 'narrow' | 'normal' | 'wide' | 'extra-wide' | 'full'
  closeOnEscape?: boolean
  closeOnClickOutside?: boolean
  showCloseButton?: boolean
  zIndex?: number
  presentation?: 'modal' | 'sheet' | 'page'
}

interface Emits {
  (e: 'confirm'): void
  (e: 'cancel'): void
}

const props = withDefaults(defineProps<Props>(), {
  danger: false,
  width: 'narrow',
  closeOnEscape: true,
  closeOnClickOutside: false,
  showCloseButton: true,
  zIndex: 50,
  presentation: 'modal',
})

const confirmText = computed(() => props.confirmText || t('common.confirm'))
const cancelText = computed(() => props.cancelText || t('common.cancel'))

const emit = defineEmits<Emits>()

const handleConfirm = () => {
  emit('confirm')
}

const handleCancel = () => {
  emit('cancel')
}
</script>
