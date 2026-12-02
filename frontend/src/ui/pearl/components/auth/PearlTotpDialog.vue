<template>
  <DialogRoot :open="true" @update:open="!$event && !verifying && emit('cancel')">
    <DialogPortal>
      <DialogOverlay class="pearl-auth-dialog-overlay" />
      <DialogContent class="pearl-ui pearl-auth-dialog" @interact-outside.prevent @escape-key-down.prevent="!verifying && emit('cancel')">
        <div class="pearl-auth-dialog-heading">
          <span class="pearl-auth-dialog-icon"><ShieldCheck :size="22" aria-hidden="true" /></span>
          <DialogTitle class="pearl-auth-dialog-title">{{ t('auth.totp.loginTitle') }}</DialogTitle>
          <DialogDescription class="pearl-auth-dialog-description">{{ t('auth.totp.loginHint') }}<span v-if="userEmailMasked" class="pearl-auth-success-email">{{ userEmailMasked }}</span></DialogDescription>
        </div>
        <input ref="hiddenOtpInputRef" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="sr-only" aria-hidden="true" tabindex="-1" @input="handleHiddenOtpInput" />
        <div class="pearl-auth-otp" role="group" :aria-label="t('auth.totp.loginTitle')">
          <input v-for="(_, index) in 6" :key="index" :ref="el => setInputRef(el, index)" type="text" maxlength="1" inputmode="numeric" pattern="[0-9]" autocomplete="off" :aria-label="digitLabel(index)" :aria-invalid="!!errorMessage" :aria-describedby="errorMessage ? 'pearl-otp-error' : undefined" :disabled="verifying" @input="handleCodeInput($event, index)" @keydown="handleKeydown($event, index)" @paste="handlePaste" />
        </div>
        <div v-if="verifying" class="pearl-auth-otp-status" role="status"><LoaderCircle :size="15" class="pearl-auth-spin" aria-hidden="true" />{{ t('common.verifying') }}</div>
        <PearlAuthNotice v-if="errorMessage" id="pearl-otp-error" class="pearl-auth-otp-cancel">{{ errorMessage }}</PearlAuthNotice>
        <PearlAuthButton variant="secondary" class="pearl-auth-otp-cancel" :disabled="verifying" @click="emit('cancel')">{{ t('common.cancel') }}</PearlAuthButton>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onMounted } from 'vue'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'reka-ui'
import { ShieldCheck, LoaderCircle } from '@lucide/vue'
import PearlAuthButton from './PearlAuthButton.vue'
import PearlAuthNotice from './PearlAuthNotice.vue'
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

const { t, locale } = useI18n()
const errorMessage = ref('')
function digitLabel(index: number) {
  return String(locale?.value || 'en').startsWith('zh') ? `验证码第 ${index + 1} 位` : `Verification code digit ${index + 1}`
}
const appStore = useAppStore()

const verifying = ref(false)
const code = ref<string[]>(['', '', '', '', '', ''])
const inputRefs = ref<(HTMLInputElement | null)[]>([])
const hiddenOtpInputRef = ref<HTMLInputElement | null>(null)

// Watch for code changes and auto-submit when 6 digits are entered
watch(
  () => code.value.join(''),
  (newCode) => {
    if (newCode) errorMessage.value = ''
    if (newCode.length === 6 && !verifying.value) {
      emit('verify', newCode)
    }
  }
)

defineExpose({
  setVerifying: (value: boolean) => { verifying.value = value },
  setError: (message: string) => {
    errorMessage.value = message
    if (message) {
      appStore.showError(message)
    }
    code.value = ['', '', '', '', '', '']
    // Clear input DOM values
    inputRefs.value.forEach(input => {
      if (input) input.value = ''
    })
    // Clear hidden autofill input
    if (hiddenOtpInputRef.value) {
      hiddenOtpInputRef.value.value = ''
    }
    nextTick(() => {
      inputRefs.value[0]?.focus()
    })
  }
})

const setInputRef = (el: any, index: number) => {
  inputRefs.value[index] = el as HTMLInputElement | null
}

const handleCodeInput = (event: Event, index: number) => {
  const input = event.target as HTMLInputElement
  const value = input.value.replace(/[^0-9]/g, '')
  code.value[index] = value

  if (value && index < 5) {
    nextTick(() => {
      inputRefs.value[index + 1]?.focus()
    })
  }
}

// Handle autofill from password managers via the hidden autocomplete="one-time-code" input
const handleHiddenOtpInput = (event: Event) => {
  const input = event.target as HTMLInputElement
  const digits = input.value.replace(/[^0-9]/g, '').slice(0, 6).split('')

  digits.forEach((digit, i) => {
    code.value[i] = digit
    if (inputRefs.value[i]) {
      inputRefs.value[i]!.value = digit
    }
  })

  for (let i = digits.length; i < 6; i++) {
    code.value[i] = ''
    if (inputRefs.value[i]) {
      inputRefs.value[i]!.value = ''
    }
  }
}

const handleKeydown = (event: KeyboardEvent, index: number) => {
  if (event.key === 'Backspace') {
    const input = event.target as HTMLInputElement
    // If current cell is empty and not the first, move to previous cell
    if (!input.value && index > 0) {
      event.preventDefault()
      inputRefs.value[index - 1]?.focus()
    }
    // Otherwise, let the browser handle the backspace naturally
    // The input event will sync code.value via handleCodeInput
  }
}

const handlePaste = (event: ClipboardEvent) => {
  event.preventDefault()
  const pastedData = event.clipboardData?.getData('text') || ''
  const digits = pastedData.replace(/[^0-9]/g, '').slice(0, 6).split('')

  // Update both the ref and the input elements
  digits.forEach((digit, index) => {
    code.value[index] = digit
    if (inputRefs.value[index]) {
      inputRefs.value[index]!.value = digit
    }
  })

  // Clear remaining inputs if pasted less than 6 digits
  for (let i = digits.length; i < 6; i++) {
    code.value[i] = ''
    if (inputRefs.value[i]) {
      inputRefs.value[i]!.value = ''
    }
  }

  const focusIndex = Math.min(digits.length, 5)
  nextTick(() => {
    inputRefs.value[focusIndex]?.focus()
  })
}

onMounted(() => {
  nextTick(() => {
    inputRefs.value[0]?.focus()
  })
})
</script>
