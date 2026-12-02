<template>
  <AuthLayout>
    <div class="pearl-auth-stack">
      <div class="pearl-auth-heading"><h2>{{ t('auth.forgotPasswordTitle') }}</h2><p>{{ t('auth.forgotPasswordHint') }}</p></div>
      <div v-if="isSubmitted" class="pearl-auth-success">
        <PearlAuthNotice tone="success" :title="t('auth.resetEmailSent')"><p>{{ t('auth.resetEmailSentHint') }}</p><span class="pearl-auth-success-email">{{ formData.email }}</span></PearlAuthNotice>
        <router-link to="/login" class="pearl-auth-button" data-variant="secondary">{{ t('auth.backToLogin') }}</router-link>
      </div>
      <form v-else @submit.prevent="handleSubmit" class="pearl-auth-form" :aria-busy="isLoading || settingsLoading">
        <PearlAuthNotice v-if="settingsLoadFailed" class="pearl-auth-settings-error">
          <p>{{ t('auth.settingsLoadFailed') }}</p>
          <button type="button" class="pearl-auth-retry" :disabled="settingsLoading" :aria-busy="settingsLoading" @click="loadPublicSettings">{{ t('common.retry') }}</button>
        </PearlAuthNotice>
        <PearlAuthNotice v-if="errorMessage">{{ errorMessage }}</PearlAuthNotice>
        <PearlAuthField id="email" v-model="formData.email" type="email" :label="t('auth.emailLabel')" :placeholder="t('auth.emailPlaceholder')" required autofocus autocomplete="email" :disabled="isLoading" :error="errors.email"><template #icon><Mail :size="17" /></template></PearlAuthField>
        <div v-if="captchaEnabled" class="pearl-auth-captcha">
          <TurnstileWidget
            ref="turnstileRef"
            :turnstile-enabled="turnstileEnabled" :turnstile-site-key="turnstileSiteKey"
            :tencent-enabled="tencentCaptchaEnabled" :tencent-app-id="tencentCaptchaAppId" :tencent-region="tencentCaptchaRegion"
            :aliyun-enabled="aliyunCaptchaEnabled" :aliyun-scene-id="aliyunCaptchaSceneId" :aliyun-prefix="aliyunCaptchaPrefix" :aliyun-region="aliyunCaptchaRegion"
            @verify="onTurnstileVerify" @expire="onTurnstileExpire" @error="onTurnstileError"
          />
          <p v-if="errors.turnstile" class="pearl-auth-field-error" role="alert">{{ errors.turnstile }}</p>
        </div>
        <PearlAuthButton type="submit" :disabled="isLoading || !settingsLoaded || (turnstileEnabled && !turnstileToken)" :loading="isLoading">
          {{ isLoading ? t('auth.sendingResetLink') : t('auth.sendResetLink') }}
          <template #trailing><ArrowRight :size="16" aria-hidden="true" /></template>
        </PearlAuthButton>
      </form>
    </div>
    <template #footer><p>{{ t('auth.rememberedPassword') }}<router-link to="/login">{{ t('auth.signIn') }}</router-link></p></template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import PearlAuthField from '@/ui/pearl/components/auth/PearlAuthField.vue'
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import PearlAuthNotice from '@/ui/pearl/components/auth/PearlAuthNotice.vue'
import { Mail, ArrowRight } from '@lucide/vue'
import TurnstileWidget from '@/ui/pearl/components/auth/PearlAuthCaptcha.vue'
import { useAppStore } from '@/stores'
import { forgotPassword } from '@/api/auth'

const { t } = useI18n()

// ==================== Stores ====================

const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSubmitted = ref<boolean>(false)
const errorMessage = ref<string>('')
const settingsLoaded = ref(false)
const settingsLoading = ref(false)
const settingsLoadFailed = ref(false)
let pageActive = true

// Public settings
const turnstileEnabled = ref<boolean>(false)
const turnstileSiteKey = ref<string>('')
const tencentCaptchaEnabled = ref<boolean>(false)
const tencentCaptchaAppId = ref<string>('')
const tencentCaptchaRegion = ref<string>('cn')
const aliyunCaptchaEnabled = ref<boolean>(false)
const aliyunCaptchaSceneId = ref<string>('')
const aliyunCaptchaPrefix = ref<string>('')
const aliyunCaptchaRegion = ref<string>('cn')

// Turnstile
const turnstileRef = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const turnstileToken = ref<string>('')
const tencentCaptchaRandstr = ref<string>('')
const aliyunCaptchaReady = computed(
  () =>
    aliyunCaptchaEnabled.value &&
    Boolean(aliyunCaptchaSceneId.value) &&
    Boolean(aliyunCaptchaPrefix.value)
)
// 动作触发式验证码（腾讯/阿里云）：提交时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

const formData = reactive({
  email: ''
})

const errors = reactive({
  email: '',
  turnstile: ''
})

const validationToastMessage = computed(() => errors.email || errors.turnstile || '')

watch(validationToastMessage, (value, previousValue) => {
  if (value && value !== previousValue) {
    appStore.showError(value)
  }
})

// ==================== Lifecycle ====================

onMounted(() => { void loadPublicSettings() })
onBeforeUnmount(() => { pageActive = false })

async function loadPublicSettings(): Promise<void> {
  if (settingsLoading.value) return
  settingsLoading.value = true
  try {
    const settings = await appStore.fetchPublicSettings()
    if (!pageActive) return
    if (!settings) throw new Error('Public settings unavailable')
    turnstileEnabled.value = settings.turnstile_enabled
    turnstileSiteKey.value = settings.turnstile_site_key || ''
    tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
    tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
    tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
    aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
    aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
    aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
    aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
    settingsLoaded.value = true
    settingsLoadFailed.value = false
  } catch (error) {
    if (!pageActive) return
    console.error('Failed to load public settings:', error)
    settingsLoadFailed.value = true
  } finally {
    if (pageActive) settingsLoading.value = false
  }
}

// ==================== Turnstile Handlers ====================

function onTurnstileVerify(token: string, randstr = ''): void {
  turnstileToken.value = token
  tencentCaptchaRandstr.value = randstr
  errors.turnstile = ''
}

function onTurnstileExpire(): void {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = t('auth.turnstileExpired')
}

function onTurnstileError(): void {
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = t('auth.turnstileFailed')
}

function resetCaptchaProof(): void {
  turnstileRef.value?.reset()
  turnstileToken.value = ''
  tencentCaptchaRandstr.value = ''
  errors.turnstile = ''
}

async function acquireActionProof(): Promise<boolean> {
  if (!actionCaptchaEnabled.value) return true

  const proof = await turnstileRef.value?.verifyAction()
  if (!proof) return false

  turnstileToken.value = proof.token
  tencentCaptchaRandstr.value = proof.randstr
  return true
}

// ==================== Validation ====================

function validateForm(): boolean {
  errors.email = ''
  errors.turnstile = ''

  let isValid = true

  // Email validation
  if (!formData.email.trim()) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
    errors.email = t('auth.invalidEmail')
    isValid = false
  }

  // Turnstile validation
  if (turnstileEnabled.value && !turnstileToken.value) {
    errors.turnstile = t('auth.completeVerification')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleSubmit(): Promise<void> {
  if (!settingsLoaded.value || isLoading.value) return
  errorMessage.value = ''

  if (!validateForm()) {
    return
  }

  if (!(await acquireActionProof())) {
    return
  }

  isLoading.value = true

  try {
    await forgotPassword({
      email: formData.email,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined
    })

    isSubmitted.value = true
    appStore.showSuccess(t('auth.resetEmailSent'))
  } catch (error: unknown) {
    const err = error as { message?: string; response?: { data?: { detail?: string } } }

    if (err.response?.data?.detail) {
      errorMessage.value = err.response.data.detail
    } else if (err.message) {
      errorMessage.value = err.message
    } else {
      errorMessage.value = t('auth.sendResetLinkFailed')
    }

    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
}
</script>
