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
          class="btn btn-secondary"
        >
          {{ cancelText }}
        </button>
        <button
          @click="handleConfirm"
          type="button"
          data-testid="confirm-dialog-confirm"
          :class="['btn', danger ? 'btn-danger' : 'btn-primary']"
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
