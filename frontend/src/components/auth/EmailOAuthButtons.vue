<template>
  <div v-if="hasProviders" class="pearl-auth-provider-item">
     <div v-if="showDivider" class="pearl-auth-divider">{{ t('auth.oauthOrContinue') }}</div>
     <PearlAuthButton v-for="provider in visibleProviders" :key="provider" variant="secondary" :disabled="disabled" :data-provider="provider" :aria-label="t('auth.emailOAuth.signIn', { providerName: provider === 'github' ? 'GitHub' : 'Google' })" @click="startLogin(provider)">
       <template #icon><GitHubMark v-if="provider === 'github'" class="pearl-auth-provider-icon" aria-hidden="true" /><GoogleMark v-else class="pearl-auth-provider-icon" aria-hidden="true" /></template>
       {{ provider === 'github' ? 'GitHub' : 'Google' }}
     </PearlAuthButton>
   </div>
</template>

<script setup lang="ts">
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import GitHubMark from './GitHubMark.vue'
import GoogleMark from './GoogleMark.vue'
import type { OAuthLoginStart } from '@/api/auth'
import { resolveAffiliateReferralCode, storeOAuthAffiliateCode } from '@/utils/oauthAffiliate'

type EmailOAuthProvider = 'github' | 'google'
const EMAIL_OAUTH_PENDING_PROVIDER_KEY = 'email_oauth_pending_provider'

const props = withDefaults(defineProps<{
  disabled?: boolean
  affCode?: string
  promoCode?: string
  githubEnabled?: boolean
  googleEnabled?: boolean
  showDivider?: boolean
}>(), {
  showDivider: true
})
const emit = defineEmits<{
  start: [request: OAuthLoginStart]
}>()

const route = useRoute()
const { t } = useI18n()

const visibleProviders = computed<EmailOAuthProvider[]>(() => {
  const providers: EmailOAuthProvider[] = []
  if (props.githubEnabled) providers.push('github')
  if (props.googleEnabled) providers.push('google')
  return providers
})

const hasProviders = computed(() => visibleProviders.value.length > 0)
function startLogin(provider: EmailOAuthProvider): void {
  const redirectTo = (route.query.redirect as string) || '/dashboard'
  const affiliateCode = resolveAffiliateReferralCode(props.affCode, route.query.aff, route.query.aff_code)
  storeOAuthAffiliateCode(affiliateCode)
  window.sessionStorage.setItem(EMAIL_OAUTH_PENDING_PROVIDER_KEY, provider)
  const params: Record<string, string> = { redirect: redirectTo }
  if (affiliateCode) {
    params.aff_code = affiliateCode
  }
  const promoCode = props.promoCode?.trim()
  if (promoCode) {
    params.promo_code = promoCode
  }
  emit('start', { provider, params })
}
</script>
