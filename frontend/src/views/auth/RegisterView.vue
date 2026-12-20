<template>
  <AuthLayout>
    <div class="pearl-auth-stack">
      <div class="pearl-auth-heading" data-auth-entrance-step="0"><h2>{{ t('auth.createAccount') }}</h2></div>
      <PearlAuthNotice v-if="!registrationEnabled && settingsLoaded" tone="info">{{ t('auth.registrationDisabled') }}</PearlAuthNotice>
      <form v-else @submit.prevent="handleRegister" class="pearl-auth-form" :aria-busy="isLoading || settingsLoading">
        <PearlAuthNotice v-if="settingsLoadFailed" class="pearl-auth-settings-error">
          <p>{{ t('auth.settingsLoadFailed') }}</p>
          <button type="button" class="pearl-auth-retry" :disabled="settingsLoading" :aria-busy="settingsLoading" @click="loadPublicSettings">{{ t('common.retry') }}</button>
        </PearlAuthNotice>
        <PearlAuthNotice v-if="errorMessage">{{ errorMessage }}</PearlAuthNotice>
        <PearlAuthField id="email" v-model="formData.email" type="email" :label="t('auth.emailLabel')" :placeholder="t('auth.emailPlaceholder')" required autofocus autocomplete="email" :disabled="credentialInputDisabled" :error="errors.email"><template #icon><Mail :size="17" /></template></PearlAuthField>
        <PearlAuthField id="password" v-model="formData.password" v-model:visible="showPassword" password :label="t('auth.passwordLabel')" :placeholder="t('auth.createPasswordPlaceholder')" :hint="t('auth.passwordHint')" required autocomplete="new-password" :disabled="credentialInputDisabled" :error="errors.password"><template #icon><LockKeyhole :size="17" /></template></PearlAuthField>
        <PearlAuthField id="confirmPassword" v-model="confirmPassword" v-model:visible="showConfirmPassword" password :label="t('auth.confirmPassword')" :placeholder="t('auth.confirmPasswordPlaceholder')" required autocomplete="new-password" :disabled="credentialInputDisabled" :error="errors.confirmPassword"><template #icon><LockKeyhole :size="17" /></template></PearlAuthField>
        <div v-if="invitationCodeEnabled" class="pearl-auth-field">
          <PearlAuthField id="invitation_code" v-model="formData.invitation_code" :label="t('auth.invitationCodeLabel')" :placeholder="t('auth.invitationCodePlaceholder')" :disabled="credentialInputDisabled" :error="errors.invitation_code || (invitationValidation.invalid ? invitationValidation.message : '')" :pending="invitationValidating" :success="invitationValidation.valid" required @input="handleInvitationCodeInput"><template #icon><Ticket :size="17" /></template></PearlAuthField>
          <p v-if="invitationValidation.valid" class="pearl-auth-validation" role="status">{{ t('auth.invitationCodeValid') }}</p>
        </div>
        <div v-else-if="affiliateEnabled" data-testid="affiliate-invitation-field">
          <PearlAuthField id="affiliate_code" v-model="formData.aff_code" :label="t('auth.invitationCodeLabel')" :placeholder="t('auth.invitationCodePlaceholder')" :disabled="credentialInputDisabled" optional><template #icon><Ticket :size="17" /></template></PearlAuthField>
        </div>
        <div v-if="promoCodeEnabled" class="pearl-auth-field">
          <PearlAuthField id="promo_code" v-model="formData.promo_code" :label="t('auth.promoCodeLabel')" :placeholder="t('auth.promoCodePlaceholder')" :disabled="credentialInputDisabled" :error="promoValidation.invalid ? promoValidation.message : ''" :pending="promoValidating" :success="promoValidation.valid" optional @input="handlePromoCodeInput"><template #icon><Gift :size="17" /></template></PearlAuthField>
          <p v-if="promoValidation.valid" class="pearl-auth-validation" role="status">{{ t('auth.promoCodeValid', { amount: promoValidation.bonusAmount?.toFixed(2) }) }}</p>
        </div>
        <div v-if="captchaEnabled" class="pearl-auth-captcha" data-testid="registration-turnstile">
          <TurnstileWidget
            ref="turnstileRef"
            :turnstile-enabled="turnstileEnabled" :turnstile-site-key="turnstileSiteKey"
            :tencent-enabled="tencentCaptchaEnabled" :tencent-app-id="tencentCaptchaAppId" :tencent-region="tencentCaptchaRegion"
            :aliyun-enabled="aliyunCaptchaEnabled" :aliyun-scene-id="aliyunCaptchaSceneId" :aliyun-prefix="aliyunCaptchaPrefix" :aliyun-region="aliyunCaptchaRegion"
            @verify="onTurnstileVerify" @expire="onTurnstileExpire" @error="onTurnstileError"
          />
          <p v-if="errors.turnstile" class="pearl-auth-field-error" role="alert">{{ errors.turnstile }}</p>
        </div>
        <div v-if="loginAgreementEnabled" data-auth-entrance-step="6" :class="{ 'pearl-auth-agreement-gate': agreementGateActive, 'pearl-auth-shake': agreementAttention }">
          <LoginAgreementPrompt
            :accepted="agreementAccepted" :documents="loginAgreementDocuments" :mode="loginAgreementMode" :updated-at="loginAgreementUpdatedAt" :visible="showAgreementModal"
            @accept="acceptLoginAgreement" @reject="rejectLoginAgreement" @open="showAgreementModal = true"
          />
        </div>
        <div data-auth-entrance-step="7">
          <PearlAuthButton type="submit" :disabled="registrationActionDisabled || (turnstileEnabled && !turnstileToken)" :loading="isLoading">
            {{ isLoading ? t('auth.processing') : emailVerifyEnabled ? t('auth.continue') : t('auth.createAccount') }}
            <template #trailing><ArrowRight :size="16" aria-hidden="true" /></template>
          </PearlAuthButton>
        </div>
      </form>
      <div v-if="showOAuthLogin" class="pearl-auth-alternatives">
        <div class="pearl-auth-divider" data-auth-entrance-step="8">{{ t('auth.oauthOrContinue') }}</div>
        <div class="pearl-auth-providers" data-auth-entrance-step="9">
          <EmailOAuthButtons :disabled="registrationActionDisabled" :aff-code="formData.aff_code" :promo-code="formData.promo_code" :github-enabled="githubOAuthEnabled" :google-enabled="googleOAuthEnabled" :show-divider="false" @start="handleOAuthStart" />
          <LinuxDoOAuthSection v-if="linuxdoOAuthEnabled" :disabled="registrationActionDisabled" :aff-code="formData.aff_code" :promo-code="formData.promo_code" :show-divider="false" @start="handleOAuthStart" />
          <WechatOAuthSection v-if="wechatOAuthEnabled" :disabled="registrationActionDisabled" :aff-code="formData.aff_code" :show-divider="false" @start="handleOAuthStart" />
          <OidcOAuthSection v-if="oidcOAuthEnabled" :disabled="registrationActionDisabled" :provider-name="oidcOAuthProviderName" :aff-code="formData.aff_code" :show-divider="false" @start="handleOAuthStart" />
        </div>
      </div>
    </div>
    <template #footer><p>{{ t('auth.alreadyHaveAccount') }}<router-link :to="loginLinkTo">{{ t('auth.signIn') }}</router-link></p></template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import LinuxDoOAuthSection from '@/components/auth/LinuxDoOAuthSection.vue'
import OidcOAuthSection from '@/components/auth/OidcOAuthSection.vue'
import WechatOAuthSection from '@/components/auth/WechatOAuthSection.vue'
import EmailOAuthButtons from '@/components/auth/EmailOAuthButtons.vue'
import LoginAgreementPrompt from '@/ui/pearl/components/auth/PearlAuthAgreement.vue'
import { useLoginAgreement } from '@/composables/useLoginAgreement'
import PearlAuthField from '@/ui/pearl/components/auth/PearlAuthField.vue'
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import PearlAuthNotice from '@/ui/pearl/components/auth/PearlAuthNotice.vue'
import { Mail, LockKeyhole, Ticket, Gift, ArrowRight } from '@lucide/vue'
import TurnstileWidget from '@/ui/pearl/components/auth/PearlAuthCaptcha.vue'
import { useAuthStore, useAppStore } from '@/stores'
import {
  buildOAuthLoginStartURL,
  isWeChatWebOAuthEnabled,
  startOAuthLogin,
  type OAuthLoginStart,
  validatePromoCode,
  validateInvitationCode
} from '@/api/auth'
import { buildAuthErrorMessage } from '@/utils/authError'
import { extractApiErrorCode, extractI18nErrorMessage } from '@/utils/apiError'
import {
  formatRegistrationEmailSuffixWhitelistForMessage,
  isRegistrationEmailPlusAliasRestricted,
  isRegistrationEmailSuffixAllowed,
  normalizeRegistrationEmailSuffixWhitelist
} from '@/utils/registrationEmailPolicy'
import {
  clearAffiliateReferralCode,
  loadAffiliateReferralCode,
  resolveAffiliateReferralCode
} from '@/utils/oauthAffiliate'

const { t, locale } = useI18n()

// ==================== Router & Stores ====================

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const appStore = useAppStore()

function resolveSafeRedirect(raw: unknown): string {
  const val = Array.isArray(raw) ? raw[0] : raw
  if (typeof val !== 'string') return ''
  const trimmed = val.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) return ''
  return trimmed
}

const safeRedirect = computed(() => resolveSafeRedirect(route.query?.redirect))
const loginLinkTo = computed(() =>
  safeRedirect.value ? { path: '/login', query: { redirect: safeRedirect.value } } : '/login'
)

// ==================== State ====================

const isLoading = ref<boolean>(false)
const settingsLoaded = ref<boolean>(false)
const settingsLoading = ref(false)
const settingsLoadFailed = ref(false)
let pageActive = true
const errorMessage = ref<string>('')
const showPassword = ref<boolean>(false)
const showConfirmPassword = ref<boolean>(false)
const confirmPassword = ref('')

// Public settings
const registrationEnabled = ref<boolean>(true)
const emailVerifyEnabled = ref<boolean>(false)
// Public settings are injected into the app store before Vue mounts. Use that
// value for the first render so a disabled promo-code field never flashes
// while the async settings request is still in flight. If injection is
// unavailable, fail closed until the request explicitly enables the field.
const promoCodeEnabled = ref<boolean>(
  appStore.cachedPublicSettings?.promo_code_enabled === true
)
const invitationCodeEnabled = ref<boolean>(false)
const affiliateEnabled = ref<boolean>(false)
const turnstileEnabled = ref<boolean>(false)
const turnstileSiteKey = ref<string>('')
const tencentCaptchaEnabled = ref<boolean>(false)
const tencentCaptchaAppId = ref<string>('')
const tencentCaptchaRegion = ref<string>('cn')
const aliyunCaptchaEnabled = ref<boolean>(false)
const aliyunCaptchaSceneId = ref<string>('')
const aliyunCaptchaPrefix = ref<string>('')
const aliyunCaptchaRegion = ref<string>('cn')
const siteName = ref<string>('Sub2API')
const linuxdoOAuthEnabled = ref<boolean>(false)
const wechatOAuthEnabled = ref<boolean>(false)
const oidcOAuthEnabled = ref<boolean>(false)
const oidcOAuthProviderName = ref<string>('OIDC')
const githubOAuthEnabled = ref<boolean>(false)
const googleOAuthEnabled = ref<boolean>(false)
const registrationEmailSuffixWhitelist = ref<string[]>([])
// 域名限量注册开关：开启时非白名单域名可注册 1 个账户（由后端判定），前端不做白名单预检。
const emailDomainQuotaEnabled = ref<boolean>(false)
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
} = useLoginAgreement(() => appStore.showWarning(t('legal.loginAgreementPrompt.registerRejectedWarning')))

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
// 动作触发式验证码（腾讯/阿里云）：提交、OAuth 启动时弹窗验证
const actionCaptchaEnabled = computed(
  () =>
    (tencentCaptchaEnabled.value && Boolean(tencentCaptchaAppId.value)) ||
    aliyunCaptchaReady.value
)
const captchaEnabled = computed(
  () =>
    (turnstileEnabled.value && Boolean(turnstileSiteKey.value)) || actionCaptchaEnabled.value
)

// Promo code validation
const promoValidating = ref<boolean>(false)
const promoValidation = reactive({
  valid: false,
  invalid: false,
  bonusAmount: null as number | null,
  message: ''
})
let promoValidateTimeout: ReturnType<typeof setTimeout> | null = null

// Invitation code validation
const invitationValidating = ref<boolean>(false)
const invitationValidation = reactive({
  valid: false,
  invalid: false,
  message: ''
})
let invitationValidateTimeout: ReturnType<typeof setTimeout> | null = null

const formData = reactive({
  email: '',
  password: '',
  promo_code: '',
  invitation_code: '',
  aff_code: ''
})

const errors = reactive({
  email: '',
  password: '',
  confirmPassword: '',
  turnstile: '',
  invitation_code: ''
})

const validationToastMessage = computed(() =>
  errors.email ||
  errors.password ||
  errors.confirmPassword ||
  (invitationValidation.invalid ? invitationValidation.message : '') ||
  errors.invitation_code ||
  (promoValidation.invalid ? promoValidation.message : '') ||
  errors.turnstile ||
  ''
)

const showOAuthLogin = computed(
  () =>
    linuxdoOAuthEnabled.value ||
    wechatOAuthEnabled.value ||
    oidcOAuthEnabled.value ||
    githubOAuthEnabled.value ||
    googleOAuthEnabled.value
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

// Keep registration inputs immediately editable; keep submission gated until agreement is accepted.
const credentialInputDisabled = computed(() => isLoading.value)
const registrationActionDisabled = computed(
  () => isLoading.value || agreementGateActive.value || !settingsLoaded.value || !registrationEnabled.value
)

watch(validationToastMessage, (value, previousValue) => {
  if (value && value !== previousValue) {
    appStore.showError(value)
  }
})

function syncAffiliateReferralCode(): string {
  const code = resolveAffiliateReferralCode(route.query.aff, route.query.aff_code)
  if (code) {
    formData.aff_code = code
  }
  return code
}

// ==================== Lifecycle ====================

onMounted(() => {
  syncAffiliateReferralCode()
  void loadPublicSettings()
  // 空闲时静默预取登录页 chunk，点击“登录”时零延迟切换
  if (typeof window !== 'undefined') {
    const prefetchLogin = () => { void import('./LoginView.vue').catch(() => {}) }
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback
    if (typeof ric === 'function') {
      ric(prefetchLogin, { timeout: 1500 })
    } else {
      globalThis.setTimeout(prefetchLogin, 600)
    }
  }
})

async function loadPublicSettings(): Promise<void> {
  if (settingsLoading.value) return
  settingsLoading.value = true
  try {
    const settings = await appStore.fetchPublicSettings()
    if (!pageActive) return
    if (!settings) throw new Error('Public settings unavailable')
    registrationEnabled.value = settings.registration_enabled
    emailVerifyEnabled.value = settings.email_verify_enabled
    promoCodeEnabled.value = settings.promo_code_enabled
    invitationCodeEnabled.value = settings.invitation_code_enabled
    affiliateEnabled.value = settings.affiliate_enabled
    turnstileEnabled.value = settings.turnstile_enabled
    turnstileSiteKey.value = settings.turnstile_site_key || ''
    tencentCaptchaEnabled.value = settings.tencent_captcha_enabled === true
    tencentCaptchaAppId.value = settings.tencent_captcha_app_id || ''
    tencentCaptchaRegion.value = settings.tencent_captcha_region || 'cn'
    aliyunCaptchaEnabled.value = settings.aliyun_captcha_enabled === true
    aliyunCaptchaSceneId.value = settings.aliyun_captcha_scene_id || ''
    aliyunCaptchaPrefix.value = settings.aliyun_captcha_prefix || ''
    aliyunCaptchaRegion.value = settings.aliyun_captcha_region || 'cn'
    siteName.value = settings.site_name || 'Sub2API'
    linuxdoOAuthEnabled.value = settings.linuxdo_oauth_enabled
    wechatOAuthEnabled.value = isWeChatWebOAuthEnabled(settings)
    oidcOAuthEnabled.value = settings.oidc_oauth_enabled
    oidcOAuthProviderName.value = settings.oidc_oauth_provider_name || 'OIDC'
    githubOAuthEnabled.value = settings.github_oauth_enabled
    googleOAuthEnabled.value = settings.google_oauth_enabled
    registrationEmailSuffixWhitelist.value = normalizeRegistrationEmailSuffixWhitelist(
      settings.registration_email_suffix_whitelist || []
    )
    emailDomainQuotaEnabled.value = settings.registration_email_domain_quota_enabled === true
    applyLoginAgreementSettings(settings)
    settingsLoaded.value = true
    settingsLoadFailed.value = false

    // Read promo code from URL parameter only if promo code is enabled
    if (promoCodeEnabled.value) {
      const promoParam = route.query.promo as string
      if (promoParam) {
        formData.promo_code = promoParam
        // Validate the promo code from URL
        await validatePromoCodeDebounced(promoParam)
      }
    }
    syncAffiliateReferralCode()
  } catch (error) {
    if (!pageActive) return
    console.error('Failed to load public settings:', error)
    settingsLoadFailed.value = true
  } finally {
    if (pageActive) settingsLoading.value = false
  }
}

watch(
  () => [route.query.aff, route.query.aff_code],
  () => {
    syncAffiliateReferralCode()
  }
)

onUnmounted(() => {
  pageActive = false
  if (promoValidateTimeout) {
    clearTimeout(promoValidateTimeout)
  }
  if (invitationValidateTimeout) {
    clearTimeout(invitationValidateTimeout)
  }
})

// ==================== Login Agreement ====================


// ==================== Promo Code Validation ====================

function handlePromoCodeInput(): void {
  const code = formData.promo_code.trim()

  // Clear previous validation
  promoValidation.valid = false
  promoValidation.invalid = false
  promoValidation.bonusAmount = null
  promoValidation.message = ''

  if (!code) {
    promoValidating.value = false
    return
  }

  // Debounce validation
  if (promoValidateTimeout) {
    clearTimeout(promoValidateTimeout)
  }

  promoValidateTimeout = setTimeout(() => {
    validatePromoCodeDebounced(code)
  }, 500)
}

async function validatePromoCodeDebounced(code: string): Promise<void> {
  if (!code.trim()) return

  promoValidating.value = true

  try {
    const result = await validatePromoCode(code)

    if (result.valid) {
      promoValidation.valid = true
      promoValidation.invalid = false
      promoValidation.bonusAmount = result.bonus_amount || 0
      promoValidation.message = ''
    } else {
      promoValidation.valid = false
      promoValidation.invalid = true
      promoValidation.bonusAmount = null
      // 根据错误码显示对应的翻译
      promoValidation.message = getPromoErrorMessage(result.error_code)
    }
  } catch (error) {
    console.error('Failed to validate promo code:', error)
    promoValidation.valid = false
    promoValidation.invalid = true
    promoValidation.message = t('auth.promoCodeInvalid')
  } finally {
    promoValidating.value = false
  }
}

function getPromoErrorMessage(errorCode?: string): string {
  switch (errorCode) {
    case 'PROMO_CODE_NOT_FOUND':
      return t('auth.promoCodeNotFound')
    case 'PROMO_CODE_EXPIRED':
      return t('auth.promoCodeExpired')
    case 'PROMO_CODE_DISABLED':
      return t('auth.promoCodeDisabled')
    case 'PROMO_CODE_MAX_USED':
      return t('auth.promoCodeMaxUsed')
    case 'PROMO_CODE_ALREADY_USED':
      return t('auth.promoCodeAlreadyUsed')
    default:
      return t('auth.promoCodeInvalid')
  }
}

// ==================== Invitation Code Validation ====================

function handleInvitationCodeInput(): void {
  const code = formData.invitation_code.trim()

  // Clear previous validation
  invitationValidation.valid = false
  invitationValidation.invalid = false
  invitationValidation.message = ''
  errors.invitation_code = ''

  if (!code) {
    return
  }

  // Debounce validation
  if (invitationValidateTimeout) {
    clearTimeout(invitationValidateTimeout)
  }

  invitationValidateTimeout = setTimeout(() => {
    validateInvitationCodeDebounced(code)
  }, 500)
}

async function validateInvitationCodeDebounced(code: string): Promise<void> {
  invitationValidating.value = true

  try {
    const result = await validateInvitationCode(code)

    if (result.valid) {
      invitationValidation.valid = true
      invitationValidation.invalid = false
      invitationValidation.message = ''
    } else {
      invitationValidation.valid = false
      invitationValidation.invalid = true
      invitationValidation.message = getInvitationErrorMessage(result.error_code)
    }
  } catch {
    invitationValidation.valid = false
    invitationValidation.invalid = true
    invitationValidation.message = t('auth.invitationCodeInvalid')
  } finally {
    invitationValidating.value = false
  }
}

function getInvitationErrorMessage(errorCode?: string): string {
  switch (errorCode) {
    case 'INVITATION_CODE_NOT_FOUND':
      return t('auth.invitationCodeInvalid')
    case 'INVITATION_CODE_INVALID':
      return t('auth.invitationCodeInvalid')
    case 'INVITATION_CODE_USED':
      return t('auth.invitationCodeInvalid')
    case 'INVITATION_CODE_DISABLED':
      return t('auth.invitationCodeInvalid')
    default:
      return t('auth.invitationCodeInvalid')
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

async function handleOAuthStart(request: OAuthLoginStart): Promise<void> {
  if (registrationActionDisabled.value) return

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

// ==================== Validation ====================

function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
}

function buildEmailSuffixNotAllowedMessage(): string {
  const normalizedWhitelist = normalizeRegistrationEmailSuffixWhitelist(
    registrationEmailSuffixWhitelist.value
  )
  if (normalizedWhitelist.length === 0) {
    return t('auth.emailSuffixNotAllowed')
  }
  const separator = String(locale.value || '').toLowerCase().startsWith('zh') ? '、' : ', '
  return t('auth.emailSuffixNotAllowedWithAllowed', {
    suffixes: formatRegistrationEmailSuffixWhitelistForMessage(normalizedWhitelist, {
      separator,
      more: (count) => t('auth.emailSuffixAllowedMore', { count })
    })
  })
}

function validateForm(): boolean {
  // Reset errors
  errors.email = ''
  errors.password = ''
  errors.confirmPassword = ''
  errors.turnstile = ''
  errors.invitation_code = ''

  let isValid = true

  if (agreementGateActive.value) {
    pulseAgreementAttention()
    appStore.showWarning(t('legal.loginAgreementPrompt.registerRequiredWarning'))
    if (loginAgreementMode.value !== 'checkbox') {
      showAgreementModal.value = true
    }
    return false
  }

  // Email validation
  if (!formData.email.trim()) {
    errors.email = t('auth.emailRequired')
    isValid = false
  } else if (!validateEmail(formData.email)) {
    errors.email = t('auth.invalidEmail')
    isValid = false
  } else if (isRegistrationEmailPlusAliasRestricted(formData.email)) {
    errors.email = t('auth.errors.EMAIL_PLUS_ALIAS_NOT_ALLOWED')
    isValid = false
  } else if (
    !emailDomainQuotaEnabled.value &&
    !isRegistrationEmailSuffixAllowed(formData.email, registrationEmailSuffixWhitelist.value)
  ) {
    // 域名限量注册关闭时保持严格白名单预检；开启时交给后端按域名额度判定
    errors.email = buildEmailSuffixNotAllowedMessage()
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

  // Confirm password validation
  if (!confirmPassword.value) {
    errors.confirmPassword = t('auth.confirmPasswordRequired')
    isValid = false
  } else if (formData.password !== confirmPassword.value) {
    errors.confirmPassword = t('auth.passwordsDoNotMatch')
    isValid = false
  }

  // Invitation code validation (required when enabled)
  if (invitationCodeEnabled.value) {
    if (!formData.invitation_code.trim()) {
      errors.invitation_code = t('auth.invitationCodeRequired')
      isValid = false
    }
  }

  // Turnstile validation
  if (turnstileEnabled.value && !turnstileToken.value) {
    errors.turnstile = t('auth.completeVerification')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleRegister(): Promise<void> {
  if (!settingsLoaded.value || !registrationEnabled.value || isLoading.value) return
  // Clear previous error
  errorMessage.value = ''

  // Validate form
  if (!validateForm()) {
    return
  }

  // Check promo code validation status
  if (formData.promo_code.trim()) {
    // If promo code is being validated, wait
    if (promoValidating.value) {
      errorMessage.value = t('auth.promoCodeValidating')
      return
    }
    // If promo code is invalid, block submission
    if (promoValidation.invalid) {
      errorMessage.value = t('auth.promoCodeInvalidCannotRegister')
      return
    }
  }

  // Check invitation code validation status (if enabled and code provided)
  if (invitationCodeEnabled.value) {
    // If still validating, wait
    if (invitationValidating.value) {
      errorMessage.value = t('auth.invitationCodeValidating')
      return
    }
    // If invitation code is invalid, block submission
    if (invitationValidation.invalid) {
      errorMessage.value = t('auth.invitationCodeInvalidCannotRegister')
      return
    }
    // If invitation code is required but not validated yet
    if (formData.invitation_code.trim() && !invitationValidation.valid) {
      errorMessage.value = t('auth.invitationCodeValidating')
      // Trigger validation
      await validateInvitationCodeDebounced(formData.invitation_code.trim())
      if (!invitationValidation.valid) {
        errorMessage.value = t('auth.invitationCodeInvalidCannotRegister')
        return
      }
    }
  }

  if (!(await acquireActionProof())) {
    return
  }

  isLoading.value = true

  try {
    const affCode = formData.aff_code.trim() || loadAffiliateReferralCode()
    if (affCode) {
      formData.aff_code = affCode
    }

    // If email verification is enabled, redirect to verification page
    if (emailVerifyEnabled.value) {
      // Keep password strictly in memory; persist only non-sensitive recovery fields.
      authStore.setPendingRegistrationPassword?.(formData.password)
      sessionStorage.setItem(
        'register_data',
        JSON.stringify({
          email: formData.email,
          turnstile_token:
            turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
          tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
          tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined,
          promo_code: formData.promo_code || undefined,
          invitation_code: formData.invitation_code || undefined,
          ...(affCode ? { aff_code: affCode } : {}),
          ...(safeRedirect.value ? { pending_redirect: safeRedirect.value } : {})
        })
      )

      // Navigate to email verification page
      await router.push('/email-verify')
      return
    }

    // Otherwise, directly register
    await authStore.register({
      email: formData.email,
      password: formData.password,
      turnstile_token:
        turnstileEnabled.value || aliyunCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_ticket: tencentCaptchaEnabled.value ? turnstileToken.value : undefined,
      tencent_captcha_randstr: tencentCaptchaEnabled.value ? tencentCaptchaRandstr.value : undefined,
      promo_code: formData.promo_code || undefined,
      invitation_code: formData.invitation_code || undefined,
      ...(affCode ? { aff_code: affCode } : {})
    })
    clearAffiliateReferralCode()

    // Show success toast
    appStore.showSuccess(t('auth.accountCreatedSuccess', { siteName: siteName.value }))

    // Redirect to intended destination or dashboard
    await router.push(safeRedirect.value || '/dashboard')
  } catch (error: unknown) {
    // Handle registration error
    errorMessage.value = buildRegistrationErrorMessage(error, t('auth.registrationFailed'))

    // Also show error toast
    appStore.showError(errorMessage.value)
  } finally {
    if (captchaEnabled.value) {
      resetCaptchaProof()
    }
    isLoading.value = false
  }
}

function buildRegistrationErrorMessage(error: unknown, fallback: string): string {
  const code = extractApiErrorCode(error)
  if (code === 'EMAIL_DOMAIN_REGISTRATION_LIMIT') {
    return t('auth.emailDomainRegistrationLimit')
  }
  if (code === 'EMAIL_BLOCKED') {
    return t('auth.errors.EMAIL_BLOCKED')
  }
  if (code === 'EMAIL_PLUS_ALIAS_NOT_ALLOWED') {
    return t('auth.errors.EMAIL_PLUS_ALIAS_NOT_ALLOWED')
  }
  if (code === 'SUBSITE_EMAIL_OCCUPIED') {
    return t('auth.errors.SUBSITE_EMAIL_OCCUPIED')
  }
  if (code === 'EMAIL_EXISTS') {
    return t('auth.errors.EMAIL_EXISTS')
  }
  return buildAuthErrorMessage(error, { fallback })
}
</script>
