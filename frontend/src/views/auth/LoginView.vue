<template>
  <AuthLayout ref="authLayout">
    <div class="pearl-auth-stack">
      <div class="pearl-auth-heading" data-auth-entrance-step="0"><h2>{{ t('auth.signIn') }}</h2></div>
      <PearlAuthNotice v-if="errorMessage">{{ errorMessage }}</PearlAuthNotice>
      <PearlAuthNotice v-if="settingsLoadFailed" class="pearl-auth-settings-error">
        <p>{{ t('auth.settingsLoadFailed') }}</p>
        <button type="button" class="pearl-auth-retry" :disabled="settingsLoading" :aria-busy="settingsLoading" @click="loadPublicSettings">{{ t('common.retry') }}</button>
      </PearlAuthNotice>
      <form @submit.prevent="handleLogin" class="pearl-auth-form" :aria-busy="isLoading || settingsLoading">
        <PearlAuthField id="email" v-model="formData.email" type="email" :label="t('auth.emailLabel')" :placeholder="t('auth.emailPlaceholder')" required autofocus autocomplete="email" :disabled="credentialInputDisabled" :error="errors.email">
          <template #icon><Mail :size="17" /></template>
        </PearlAuthField>
        <PearlAuthField id="password" v-model="formData.password" v-model:visible="showPassword" password :label="t('auth.passwordLabel')" :placeholder="t('auth.passwordPlaceholder')" required autocomplete="current-password" :disabled="credentialInputDisabled" :error="errors.password">
          <template #icon><LockKeyhole :size="17" /></template>
          <template v-if="passwordResetEnabled && !backendModeEnabled" #action><router-link to="/forgot-password">{{ t('auth.forgotPassword') }}</router-link></template>
        </PearlAuthField>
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
        <div v-if="loginAgreementEnabled" data-auth-entrance-step="3" :class="{ 'pearl-auth-agreement-gate': agreementGateActive, 'pearl-auth-shake': agreementAttention }">
          <LoginAgreementPrompt
            :accepted="agreementAccepted" :documents="loginAgreementDocuments" :mode="loginAgreementMode" :updated-at="loginAgreementUpdatedAt" :visible="showAgreementModal"
            @accept="acceptLoginAgreement" @reject="rejectLoginAgreement" @open="showAgreementModal = true"
          />
        </div>
        <div data-auth-entrance-step="4">
          <PearlAuthButton type="submit" :aria-label="isLoading ? t('auth.signingIn') : t('auth.signIn')" :loading="isLoading" :disabled="authActionDisabled || (turnstileEnabled && !turnstileToken)">
            {{ isLoading ? t('auth.signingIn') : signInButtonLabel }}
          </PearlAuthButton>
        </div>
      </form>
      <div v-if="showPasskeyLogin || showOAuthLogin" class="pearl-auth-alternatives">
        <div class="pearl-auth-divider" data-auth-entrance-step="5">{{ t('auth.oauthOrContinue') }}</div>
        <div v-if="showPasskeyLogin" data-auth-entrance-step="6">
          <PearlAuthButton variant="secondary" data-testid="passkey-login" :disabled="authActionDisabled" :loading="passkeyLoading" @click="handlePasskeyLogin">
            <template #icon><Fingerprint :size="19" aria-hidden="true" /></template>
            {{ passkeyLoading ? t('auth.passkeySigningIn') : t('auth.passkeySignIn') }}
          </PearlAuthButton>
        </div>
        <div v-if="showOAuthLogin" class="pearl-auth-providers" data-auth-entrance-step="7">
          <EmailOAuthButtons :disabled="authActionDisabled" :github-enabled="githubOAuthEnabled" :google-enabled="googleOAuthEnabled" :show-divider="false" @start="handleOAuthStart" />
          <LinuxDoOAuthSection v-if="linuxdoOAuthEnabled" :disabled="authActionDisabled" :show-divider="false" @start="handleOAuthStart" />
          <DingTalkOAuthSection v-if="dingtalkOAuthEnabled" :disabled="authActionDisabled" :show-divider="false" @start="handleOAuthStart" />
          <WechatOAuthSection v-if="wechatOAuthEnabled" :disabled="authActionDisabled" :show-divider="false" @start="handleOAuthStart" />
          <OidcOAuthSection v-if="oidcOAuthEnabled" :disabled="authActionDisabled" :provider-name="oidcOAuthProviderName" :show-divider="false" @start="handleOAuthStart" />
        </div>
      </div>
    </div>
    <template v-if="!backendModeEnabled && publicSettingsLoaded && registrationEnabled" #footer>
      <p>{{ t('auth.dontHaveAccount') }}<router-link :to="registerLinkTo">{{ t('auth.signUp') }}</router-link></p>
    </template>
  </AuthLayout>
  <TotpLoginModal v-if="show2FAModal" ref="totpModalRef" :temp-token="totpTempToken" :user-email-masked="totpUserEmailMasked" @verify="handle2FAVerify" @cancel="handle2FACancel" />
</template>

<script setup lang="ts">
import { computed, ref, reactive, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import LinuxDoOAuthSection from '@/components/auth/LinuxDoOAuthSection.vue'
import DingTalkOAuthSection from '@/components/auth/DingTalkOAuthSection.vue'
import OidcOAuthSection from '@/components/auth/OidcOAuthSection.vue'
import WechatOAuthSection from '@/components/auth/WechatOAuthSection.vue'
import EmailOAuthButtons from '@/components/auth/EmailOAuthButtons.vue'
import LoginAgreementPrompt from '@/ui/pearl/components/auth/PearlAuthAgreement.vue'
import { useLoginAgreement } from '@/composables/useLoginAgreement'
import TotpLoginModal from '@/ui/pearl/components/auth/PearlTotpDialog.vue'
import PearlAuthField from '@/ui/pearl/components/auth/PearlAuthField.vue'
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import PearlAuthNotice from '@/ui/pearl/components/auth/PearlAuthNotice.vue'
import { Mail, LockKeyhole, Fingerprint } from '@lucide/vue'
import TurnstileWidget from '@/ui/pearl/components/auth/PearlAuthCaptcha.vue'
import { useAuthStore, useAppStore } from '@/stores'
import { prefetchWorkspaceRoute } from '@/theme/workspace-prefetch'
import {
  buildOAuthLoginStartURL,
  isTotp2FARequired,
  isWeChatWebOAuthEnabled,
  startOAuthLogin,
  type OAuthLoginStart
} from '@/api/auth'
import type {
  ActionCaptchaRequestProof,
  TotpLoginResponse
} from '@/types'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { clearAllAffiliateReferralCodes } from '@/utils/oauthAffiliate'

const { t, locale } = useI18n()
const signInButtonLabel = computed(() => locale.value.startsWith('zh') ? [...t('auth.signIn')].join(' ') : t('auth.signIn'))

// ==================== Router & Stores ====================

const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()

function resolveSafeRedirect(raw: unknown): string {
  const val = Array.isArray(raw) ? raw[0] : raw
  if (typeof val !== 'string') return ''
  const trimmed = val.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) return ''
  return trimmed
}

const safeRedirect = computed(() => resolveSafeRedirect(router.currentRoute.value.query?.redirect))
const registerLinkTo = computed(() =>
  safeRedirect.value ? { path: '/register', query: { redirect: safeRedirect.value } } : '/register'
)
// ==================== State ====================

const isLoading = ref<boolean>(false)
const passkeyLoading = ref<boolean>(false)
const errorMessage = ref<string>('')
const showPassword = ref<boolean>(false)
const publicSettingsLoaded = ref<boolean>(false)
const settingsLoading = ref(false)
const settingsLoadFailed = ref(false)
let pageActive = true

// Public settings
const registrationEnabled = ref<boolean>(false)
const turnstileEnabled = ref<boolean>(false)
const turnstileSiteKey = ref<string>('')
const tencentCaptchaEnabled = ref<boolean>(false)
const tencentCaptchaAppId = ref<string>('')
const tencentCaptchaRegion = ref<string>('cn')
const aliyunCaptchaEnabled = ref<boolean>(false)
const aliyunCaptchaSceneId = ref<string>('')
const aliyunCaptchaPrefix = ref<string>('')
const aliyunCaptchaRegion = ref<string>('cn')
const linuxdoOAuthEnabled = ref<boolean>(false)
const dingtalkOAuthEnabled = ref<boolean>(false)
const wechatOAuthEnabled = ref<boolean>(false)
const backendModeEnabled = ref<boolean>(false)
const oidcOAuthEnabled = ref<boolean>(false)
const oidcOAuthProviderName = ref<string>('OIDC')
const githubOAuthEnabled = ref<boolean>(false)
const googleOAuthEnabled = ref<boolean>(false)
const passwordResetEnabled = ref<boolean>(false)
const passkeyEnabled = ref<boolean>(false)
const {
  loginAgreementEnabled,
  loginAgreementMode,
  loginAgreementUpdatedAt,
  loginAgreementDocuments,
  agreementAccepted,
  showAgreementModal,
  applyLoginAgreementSettings,
  acceptLoginAgreement,
  rejectLoginAgreement,
} = useLoginAgreement(() => appStore.showWarning(t('legal.loginAgreementPrompt.loginRejectedWarning')))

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
// 动作触发式验证码（腾讯/阿里云）：提交、OAuth 启动、passkey 时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

// 2FA state
const show2FAModal = ref<boolean>(false)
const totpTempToken = ref<string>('')
const totpUserEmailMasked = ref<string>('')
const totpModalRef = ref<InstanceType<typeof TotpLoginModal> | null>(null)

const formData = reactive({
  email: '',
  password: ''
})

const errors = reactive({
  email: '',
  password: '',
  turnstile: ''
})

const validationToastMessage = computed(
  () => errors.email || errors.password || errors.turnstile || ''
)

const agreementGateActive = computed(
  () => loginAgreementEnabled.value && !agreementAccepted.value
)
const agreementAttention = ref(false)
function pulseAgreementAttention() {
  agreementAttention.value = false
  requestAnimationFrame(() => { agreementAttention.value = true })
  window.setTimeout(() => { agreementAttention.value = false }, 650)
}

// Allow users to fill credentials immediately even before checking the legal checkbox;
// explicit acceptance remains enforced before submitting or starting Passkey/OAuth.
const credentialInputDisabled = computed(
  () => isLoading.value || passkeyLoading.value
)
const authActionDisabled = computed(
  () => isLoading.value || passkeyLoading.value || agreementGateActive.value || !publicSettingsLoaded.value
)

const showPasskeyLogin = computed(
  () => passkeyEnabled.value && typeof window.PublicKeyCredential !== 'undefined'
)

const showOAuthLogin = computed(
  () =>
    !backendModeEnabled.value &&
    (linuxdoOAuthEnabled.value ||
      dingtalkOAuthEnabled.value ||
      wechatOAuthEnabled.value ||
      oidcOAuthEnabled.value ||
      githubOAuthEnabled.value ||
      googleOAuthEnabled.value)
)

watch(validationToastMessage, (value, previousValue) => {
  if (value && value !== previousValue) {
    appStore.showError(value)
  }
})

// ==================== Lifecycle ====================

onMounted(() => {
  const expiredFlag = sessionStorage.getItem('auth_expired')
  if (expiredFlag) {
    sessionStorage.removeItem('auth_expired')
    const message = t('auth.reloginRequired')
    errorMessage.value = message
    appStore.showWarning(message)
  }

  void loadPublicSettings()

  // 空闲时静默预取注册页 chunk，点击“注册”时零延迟切换
  if (typeof window !== 'undefined') {
    const prefetchRegister = () => { void import('./RegisterView.vue').catch(() => {}) }
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback
    if (typeof ric === 'function') {
      ric(prefetchRegister, { timeout: 1500 })
    } else {
      globalThis.setTimeout(prefetchRegister, 600)
    }
  }
})
onBeforeUnmount(() => { pageActive = false })

async function loadPublicSettings(): Promise<void> {
  if (settingsLoading.value) return
  settingsLoading.value = true
  try {
    // Reuse server-injected settings and the shell's shared in-flight request.
    const settings = await appStore.fetchPublicSettings()
    if (!pageActive) return
    if (!settings) throw new Error('Public settings unavailable')
    registrationEnabled.value = settings.registration_enabled === true
    turnstileEnabled.value = settings.turnstile_enabled
    turnstileSiteKey.value = settings.turnstile_site_key || ''
    tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
    tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
    tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
    aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
    aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
    aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
    aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
    linuxdoOAuthEnabled.value = settings.linuxdo_oauth_enabled
    dingtalkOAuthEnabled.value = settings.dingtalk_oauth_enabled ?? false
    wechatOAuthEnabled.value = isWeChatWebOAuthEnabled(settings)
    backendModeEnabled.value = settings.backend_mode_enabled
    oidcOAuthEnabled.value = settings.oidc_oauth_enabled
    oidcOAuthProviderName.value = settings.oidc_oauth_provider_name || 'OIDC'
    githubOAuthEnabled.value = settings.github_oauth_enabled
    googleOAuthEnabled.value = settings.google_oauth_enabled
    passwordResetEnabled.value = settings.password_reset_enabled
    passkeyEnabled.value = settings.passkey_enabled === true
    applyLoginAgreementSettings(settings)
    publicSettingsLoaded.value = true
    settingsLoadFailed.value = false
  } catch (error) {
    if (!pageActive) return
    console.error('Failed to load public settings:', error)
    settingsLoadFailed.value = true
  } finally {
    if (pageActive) settingsLoading.value = false
  }
}

// ==================== Login Agreement ====================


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
  // Reset errors
  errors.email = ''
  errors.password = ''
  errors.turnstile = ''

  let isValid = true

  if (agreementGateActive.value) {
    pulseAgreementAttention()
    appStore.showWarning(t('legal.loginAgreementPrompt.loginRequiredWarning'))
    if (loginAgreementMode.value !== 'checkbox') {
      showAgreementModal.value = true
    }
    return false
  }

  // Email validation
  const normalizedEmail = formData.email.trim()
  if (normalizedEmail !== formData.email) formData.email = normalizedEmail
  if (!normalizedEmail) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    errors.email = t('auth.invalidEmail')
    isValid = false
  }

  // Password validation
  if (!formData.password) {
    errors.password = t('auth.passwordRequired')
    isValid = false
  } else if (formData.password.length < 6) {
    errors.password = t('auth.passwordMinLength')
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

const authLayout = ref<InstanceType<typeof AuthLayout>>()
async function navigateAfterLogin(): Promise<void> {
  const loginPath = router.currentRoute.value.fullPath
  const redirectTo = safeRedirect.value || '/dashboard'
  // Download the destination while its door opens; navigation still owns guards.
  void prefetchWorkspaceRoute(router, redirectTo)
  try {
    await authLayout.value?.enter?.()
    if (router.currentRoute.value.fullPath !== loginPath) return
    await router.push(redirectTo)
  } finally { authLayout.value?.reset?.() }
}

async function handleLogin(): Promise<void> {
  if (!publicSettingsLoaded.value || isLoading.value || passkeyLoading.value) return
  // Clear previous error
  errorMessage.value = ''

  // Validate form
  if (!validateForm()) {
    return
  }

  if (!(await acquireActionProof())) {
    return
  }

  isLoading.value = true

  try {
    // Call auth store login（阿里云 captchaVerifyParam 复用 turnstile_token 字段）
    const response = await authStore.login({
      email: formData.email.trim(),
      password: formData.password,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value
        ? tencentCaptchaRandstr.value
        : undefined
    })

    // Check if 2FA is required
    if (isTotp2FARequired(response)) {
      const totpResponse = response as TotpLoginResponse
      totpTempToken.value = totpResponse.temp_token || ''
      totpUserEmailMasked.value = totpResponse.user_email_masked || ''
      show2FAModal.value = true
      isLoading.value = false
      return
    }

    // Show success toast
    clearAllAffiliateReferralCodes()
    appStore.showSuccess(t('auth.loginSuccess'))

    // Redirect to dashboard or intended route
    await navigateAfterLogin()
  } catch (error: unknown) {
    errorMessage.value = extractI18nErrorMessage(error, t, 'auth.errors', t('auth.loginFailed'))

    // Also show error toast
    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
}

async function handlePasskeyLogin(): Promise<void> {
  if (!publicSettingsLoaded.value || isLoading.value || passkeyLoading.value) return
  if (agreementGateActive.value) {
    appStore.showWarning(t('legal.loginAgreementPrompt.loginRequiredWarning'))
    if (loginAgreementMode.value !== 'checkbox') {
      showAgreementModal.value = true
    }
    return
  }

  passkeyLoading.value = true
  try {
    let proof: ActionCaptchaRequestProof | undefined
    if (actionCaptchaEnabled.value) {
      const result = await turnstileRef.value?.verifyAction()
      if (!result) return
      proof = tencentCaptchaEnabled.value
        ? {
            tencent_captcha_ticket: result.token,
            tencent_captcha_randstr: result.randstr
          }
        : { turnstile_token: result.token }
    }

    await authStore.loginWithPasskey(proof)
    clearAllAffiliateReferralCodes()
    appStore.showSuccess(t('auth.loginSuccess'))
    await navigateAfterLogin()
  } catch (error: unknown) {
    const fallback = error instanceof DOMException && error.name === 'NotAllowedError'
      ? t('auth.passkeyCancelled')
      : t('auth.passkeyFailed')
    errorMessage.value = extractI18nErrorMessage(error, t, 'auth.errors', fallback)
    appStore.showError(errorMessage.value)
  } finally {
    if (actionCaptchaEnabled.value) {
      resetCaptchaProof()
    }
    passkeyLoading.value = false
  }
}

async function handleOAuthStart(request: OAuthLoginStart): Promise<void> {
  if (authActionDisabled.value) return

  if (!actionCaptchaEnabled.value) {
    window.location.href = buildOAuthLoginStartURL(request)
    return
  }

  isLoading.value = true
  try {
    const proof = await turnstileRef.value?.verifyAction()
    if (!proof) return

    const result = await startOAuthLogin(
      request,
      tencentCaptchaEnabled.value
        ? {
            tencent_captcha_ticket: proof.token,
            tencent_captcha_randstr: proof.randstr
          }
        : { turnstile_token: proof.token }
    )
    window.location.href = result.authorize_url
  } catch (error: unknown) {
    errorMessage.value = extractI18nErrorMessage(
      error,
      t,
      'auth.errors',
      t('auth.turnstileFailed')
    )
    appStore.showError(errorMessage.value)
  } finally {
    resetCaptchaProof()
    isLoading.value = false
  }
}

// ==================== 2FA Handlers ====================

async function handle2FAVerify(code: string): Promise<void> {
  if (totpModalRef.value) {
    totpModalRef.value.setVerifying(true)
  }

  try {
    await authStore.login2FA(totpTempToken.value, code)

    // Close modal and show success
    show2FAModal.value = false
    clearAllAffiliateReferralCodes()
    appStore.showSuccess(t('auth.loginSuccess'))

    // Redirect to dashboard or intended route
    await navigateAfterLogin()
  } catch (error: unknown) {
    const err = error as { message?: string; response?: { data?: { message?: string } } }
    const message = err.response?.data?.message || err.message || t('auth.totp.loginFailed')

    if (totpModalRef.value) {
      totpModalRef.value.setError(message)
      totpModalRef.value.setVerifying(false)
    }
  }
}

function handle2FACancel(): void {
  show2FAModal.value = false
  totpTempToken.value = ''
  totpUserEmailMasked.value = ''
}
</script>
