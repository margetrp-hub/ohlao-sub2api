<template>
  <DialogRoot :open="true" @update:open="!$event && !verifying && emit('cancel')">
    <DialogPortal>
      <DialogOverlay class="pearl-auth-dialog-overlay" />
      <DialogContent ref="dialogContentRef" class="pearl-ui pearl-auth-dialog" @interact-outside.prevent @escape-key-down.prevent="!verifying && emit('cancel')">
        <div class="pearl-auth-dialog-heading">
          <span class="pearl-auth-dialog-icon"><ShieldCheck :size="22" aria-hidden="true" /></span>
          <DialogTitle class="pearl-auth-dialog-title">{{ t('auth.totp.loginTitle') }}</DialogTitle>
          <DialogDescription class="pearl-auth-dialog-description">{{ t('auth.totp.loginHint') }}<span v-if="userEmailMasked" class="pearl-auth-success-email">{{ userEmailMasked }}</span></DialogDescription>
        </div>
        <div class="pearl-auth-pin-dialog">
          <UiPinInput
            v-model="code"
            :label="t('auth.totp.loginTitle')"
            :length="6"
            :disabled="verifying"
            :error="errorMessage || undefined"
            @complete="handlePinComplete"
          />
        </div>
        <div v-if="verifying" class="pearl-auth-otp-status" role="status"><LoaderCircle :size="15" class="pearl-auth-spin" aria-hidden="true" />{{ t('common.verifying') }}</div>
        <PearlAuthButton variant="secondary" class="pearl-auth-otp-cancel" :disabled="verifying" @click="emit('cancel')">{{ t('common.cancel') }}</PearlAuthButton>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onMounted } from 'vue'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'reka-ui'
import { ShieldCheck, LoaderCircle } from '@lucide/vue'
import { UiPinInput } from '@ai-design-system/ui/primitives'
import PearlAuthButton from './PearlAuthButton.vue'
import './auth.css'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'

defineProps<{
  tempToken: string
  userEmailMasked?: string
}>()

const emit = defineEmits<{
  verify: [code: string]
  cancel: []
}>()

const { t } = useI18n()
const errorMessage = ref('')
const appStore = useAppStore()

const verifying = ref(false)
const code = ref<string[]>([])
const dialogContentRef = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)

function focusFirstPinInput() {
  const host = dialogContentRef.value && '$el' in dialogContentRef.value
    ? dialogContentRef.value.$el
    : dialogContentRef.value
  const root = host instanceof HTMLElement ? host : document
  root.querySelector<HTMLInputElement>('.ui-pin-digit')?.focus()
}

function handlePinComplete(completedCode: string) {
  if (completedCode.length === 6 && !verifying.value) {
    emit('verify', completedCode)
  }
}

watch(
  () => code.value.join(''),
  (newCode) => {
    if (newCode) errorMessage.value = ''
  }
)

defineExpose({
  setVerifying: (value: boolean) => { verifying.value = value },
  setError: (message: string) => {
    errorMessage.value = message
    if (message) {
      appStore.showError(message)
    }
    code.value = []
    nextTick(() => {
      focusFirstPinInput()
    })
  }
})

onMounted(() => {
  nextTick(() => {
    focusFirstPinInput()
  })
})
</script>
