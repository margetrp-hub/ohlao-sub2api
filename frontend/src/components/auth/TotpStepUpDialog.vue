<template>
  <Teleport to="body">
    <div
      v-if="controller.visible.value"
      class="fixed inset-0 z-[100000020] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      @keydown.esc.stop="handleCancel"
    >
      <div class="flex min-h-full items-center justify-center p-4">
        <div class="fixed inset-0 bg-black/50 transition-opacity" @click="handleCancel"></div>

        <div class="relative w-full max-w-md transform rounded-xl border border-ui-border bg-ui-surface p-6 shadow-xl transition-[color,background-color,border-color,transform,opacity]">
          <div class="mb-6 text-center">
            <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-100 dark:bg-primary-900/30">
              <svg class="h-6 w-6 text-primary-600 dark:text-primary-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </div>
            <h3 class="mt-4 text-xl font-semibold text-ui-text">
              {{ t('stepUp.title') }}
            </h3>
            <p class="mt-2 text-sm text-ui-muted">
              {{ t('stepUp.hint') }}
            </p>
          </div>

          <div ref="pinWrapRef" class="mb-6 flex flex-col items-center">
            <UiPinInput
              v-model="code"
              :label="t('stepUp.title')"
              :length="6"
              :disabled="verifying"
              :error="errorMessage || undefined"
              class="pearl-stepup-pin"
              @complete="handlePinComplete"
            />
            <div v-if="verifying" class="mt-3 flex items-center justify-center gap-2 text-sm text-ui-muted">
              <div class="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-500"></div>
              {{ t('common.verifying') }}
            </div>
          </div>

          <button
            type="button"
            class="btn btn-secondary w-full"
            :disabled="verifying"
            @click="handleCancel"
          >
            {{ t('common.cancel') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiPinInput } from '@ai-design-system/ui/primitives'
import { useAppStore } from '@/stores'
import { totpAPI } from '@/api'
import type { StepUpController } from '@/composables/useStepUp'

const props = defineProps<{
  controller: StepUpController
}>()

const { t } = useI18n()
const appStore = useAppStore()

const verifying = ref(false)
const errorMessage = ref('')
const code = ref<string[]>([])
const pinWrapRef = ref<HTMLElement | null>(null)

function focusFirstPinInput() {
  pinWrapRef.value?.querySelector<HTMLInputElement>('.ui-pin-digit')?.focus()
}

// Focus the first cell whenever the dialog opens.
watch(
  () => props.controller.visible.value,
  (open) => {
    if (open) {
      errorMessage.value = ''
      resetInputs()
      nextTick(() => focusFirstPinInput())
    }
  }
)

watch(
  () => code.value.join(''),
  (val) => {
    if (val) errorMessage.value = ''
  }
)

function handlePinComplete(otp: string) {
  if (otp.length === 6 && !verifying.value) {
    void submit(otp)
  }
}

async function submit(otp: string) {
  verifying.value = true
  try {
    await totpAPI.stepUp(otp)
    verifying.value = false
    errorMessage.value = ''
    resetInputs()
    props.controller.onVerified()
  } catch (err: any) {
    verifying.value = false
    const msg = err?.message || t('stepUp.verifyFailed')
    errorMessage.value = msg
    appStore.showError(msg)
    resetInputs()
    nextTick(() => focusFirstPinInput())
  }
}

function resetInputs() {
  code.value = []
}

function handleCancel() {
  if (verifying.value) return
  props.controller.onCancel()
}
</script>

<style scoped>
.pearl-stepup-pin :deep(> label) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}
.pearl-stepup-pin :deep(.ui-pin-input) {
  justify-content: center;
}
</style>
