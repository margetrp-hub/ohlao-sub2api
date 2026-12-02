<template>
  <AuthLayout>
    <div class="pearl-auth-stack">
      <div class="pearl-auth-heading"><h2>{{ t('auth.resetPasswordTitle') }}</h2><p>{{ t('auth.resetPasswordHint') }}</p></div>
      <div v-if="isInvalidLink" class="pearl-auth-success">
        <PearlAuthNotice :title="t('auth.invalidResetLink')">{{ t('auth.invalidResetLinkHint') }}</PearlAuthNotice>
        <router-link to="/forgot-password" class="pearl-auth-button" data-variant="secondary">{{ t('auth.requestNewResetLink') }}</router-link>
      </div>
      <div v-else-if="isSuccess" class="pearl-auth-success">
        <PearlAuthNotice tone="success" :title="t('auth.passwordResetSuccess')">{{ t('auth.passwordResetSuccessHint') }}</PearlAuthNotice>
        <router-link to="/login" class="pearl-auth-button">{{ t('auth.signIn') }}</router-link>
      </div>
      <form v-else @submit.prevent="handleSubmit" class="pearl-auth-form" :aria-busy="isLoading">
        <PearlAuthNotice v-if="errorMessage">{{ errorMessage }}<router-link to="/forgot-password" class="pearl-auth-link">{{ t('auth.requestNewResetLink') }}</router-link></PearlAuthNotice>
        <PearlAuthField id="email" :model-value="email" type="email" :label="t('auth.emailLabel')" readonly disabled><template #icon><Mail :size="17" /></template></PearlAuthField>
        <PearlAuthField id="password" v-model="formData.password" v-model:visible="showPassword" password :label="t('auth.newPassword')" :placeholder="t('auth.newPasswordPlaceholder')" required autofocus autocomplete="new-password" :disabled="isLoading" :error="errors.password"><template #icon><LockKeyhole :size="17" /></template></PearlAuthField>
        <PearlAuthField id="confirmPassword" v-model="formData.confirmPassword" v-model:visible="showConfirmPassword" password :label="t('auth.confirmPassword')" :placeholder="t('auth.confirmPasswordPlaceholder')" required autocomplete="new-password" :disabled="isLoading" :error="errors.confirmPassword"><template #icon><LockKeyhole :size="17" /></template></PearlAuthField>
        <PearlAuthButton type="submit" :disabled="isLoading" :loading="isLoading">{{ isLoading ? t('auth.resettingPassword') : t('auth.resetPassword') }}<template #trailing><ArrowRight :size="16" aria-hidden="true" /></template></PearlAuthButton>
      </form>
    </div>
    <template #footer><p>{{ t('auth.rememberedPassword') }}<router-link to="/login">{{ t('auth.signIn') }}</router-link></p></template>
  </AuthLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import PearlAuthField from '@/ui/pearl/components/auth/PearlAuthField.vue'
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import PearlAuthNotice from '@/ui/pearl/components/auth/PearlAuthNotice.vue'
import { Mail, LockKeyhole, ArrowRight } from '@lucide/vue'
import { useAppStore } from '@/stores'
import { resetPassword } from '@/api/auth'

const { t } = useI18n()

// ==================== Router & Stores ====================

const route = useRoute()
const appStore = useAppStore()

// ==================== State ====================

const isLoading = ref<boolean>(false)
const isSuccess = ref<boolean>(false)
const errorMessage = ref<string>('')
const showPassword = ref<boolean>(false)
const showConfirmPassword = ref<boolean>(false)

// URL parameters
const email = ref<string>('')
const token = ref<string>('')

const formData = reactive({
  password: '',
  confirmPassword: ''
})

const errors = reactive({
  password: '',
  confirmPassword: ''
})

const validationToastMessage = computed(
  () => errors.password || errors.confirmPassword || ''
)

watch(validationToastMessage, (value, previousValue) => {
  if (value && value !== previousValue) {
    appStore.showError(value)
  }
})

// Check if the reset link is valid (has email and token)
const isInvalidLink = computed(() => !email.value || !token.value)

// ==================== Lifecycle ====================

onMounted(() => {
  // Get email and token from URL query parameters
  email.value = (route.query.email as string) || ''
  token.value = (route.query.token as string) || ''

  if (!email.value || !token.value) {
    appStore.showError(t('auth.invalidResetLink'))
  }
})

// ==================== Validation ====================

function validateForm(): boolean {
  errors.password = ''
  errors.confirmPassword = ''

  let isValid = true

  // Password validation
  if (!formData.password) {
    errors.password = t('auth.passwordRequired')
    isValid = false
  } else if (formData.password.length < 6) {
    errors.password = t('auth.passwordMinLength')
    isValid = false
  }

  // Confirm password validation
  if (!formData.confirmPassword) {
    errors.confirmPassword = t('auth.confirmPasswordRequired')
    isValid = false
  } else if (formData.password !== formData.confirmPassword) {
    errors.confirmPassword = t('auth.passwordsDoNotMatch')
    isValid = false
  }

  return isValid
}

// ==================== Form Handlers ====================

async function handleSubmit(): Promise<void> {
  errorMessage.value = ''

  if (!validateForm()) {
    return
  }

  isLoading.value = true

  try {
    await resetPassword({
      email: email.value,
      token: token.value,
      new_password: formData.password
    })

    isSuccess.value = true
    appStore.showSuccess(t('auth.passwordResetSuccess'))
  } catch (error: unknown) {
    const err = error as { message?: string; response?: { data?: { detail?: string; code?: string } } }

    // Check for invalid/expired token error
    if (err.response?.data?.code === 'INVALID_RESET_TOKEN') {
      errorMessage.value = t('auth.invalidOrExpiredToken')
    } else if (err.response?.data?.detail) {
      errorMessage.value = err.response.data.detail
    } else if (err.message) {
      errorMessage.value = err.message
    } else {
      errorMessage.value = t('auth.resetPasswordFailed')
    }

    appStore.showError(errorMessage.value)
  } finally {
    isLoading.value = false
  }
}
</script>
